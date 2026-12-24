//! Coldshell core: sunlight in, heat out.
//!
//! Plain C ABI, no bindgen. Every call reads f64 values from `inp()` and writes to `out()`.
//! app/src/core/kernel.ts is the typed wrapper; the buffer layouts are defined there and here only.
pub mod complex;
pub mod film;
pub mod heat;
pub mod mie;
pub mod optics;
pub mod quad;
pub mod rt;

use film::*;
use heat::*;
use optics::Voids;
use rt::Fate;

const N_IN: usize = 200_000;
const N_OUT: usize = 400_000;

struct State {
    inp: Vec<f64>,
    out: Vec<f64>,
    model: Option<Model>,
    black: Option<Fluxes>,
    fx: Option<Fluxes>,
    solar_abs: f64,
}
static mut STATE: State = State { inp: vec![], out: vec![], model: None, black: None, fx: None, solar_abs: 0.0 };

#[allow(static_mut_refs)]
fn st() -> &'static mut State {
    // WebAssembly runs one thread per instance, so there is a single user of this state
    unsafe { &mut STATE }
}
#[no_mangle]
pub extern "C" fn inp() -> *mut f64 {
    let s = st();
    if s.inp.is_empty() {
        s.inp = vec![0.0; N_IN];
        s.out = vec![0.0; N_OUT];
    }
    s.inp.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn out() -> *const f64 {
    st().out.as_ptr()
}
/// `inp` holds model.bin.
#[no_mangle]
pub extern "C" fn init(len: usize) -> i32 {
    let s = st();
    if len > N_IN || s.inp.is_empty() {
        return -1;
    }
    let m = Model::new(&s.inp[..len]);
    s.black = Some(black(&m));
    s.model = Some(m);
    0
}

/// inp: thickness, air, substrate, impurity_k, order, ignore_voids, n, then (id, share, d50, sigma) x n
fn recipe(d: &[f64]) -> Option<Recipe> {
    let n = d[6] as usize;
    let mut fillers = vec![];
    for i in 0..n.min(FILLERS.len()) {
        let q = &d[7 + 4 * i..];
        if q[0] < 0.0 || q[0] as usize >= FILLERS.len() || q[1..4].iter().any(|v| !v.is_finite()) {
            return None;
        }
        fillers.push((q[0] as usize, q[1].clamp(0.0, 0.95), q[2].clamp(0.02, 20.0), q[3].clamp(1.0, 3.0)));
    }
    if d[..6].iter().any(|v| !v.is_finite()) {
        return None;
    }
    Some(Recipe {
        fillers,
        thickness_um: d[0].clamp(1.0, 5000.0),
        air: d[1].clamp(0.0, 0.8),
        substrate: d[2].clamp(0.0, 1.0),
        impurity_k: d[3].clamp(0.0, 0.1),
        order: d[4].clamp(0.0, 1.0),
        voids: if d[5] > 0.5 { Voids::Ignore } else { Voids::Blend },
    })
}

/// Solves the film and stores its long-wave tables for the calls below.
/// out: R_paper, R_solar(normal), R_solar(hemi), window emissivity, absorbed by substrate, 0,0,0,
/// then NW values each of: R normal, R hemispheric, and (if step = 1) reduced scattering, absorption, index;
/// then emit[NTEMP], sky[NPW*NTEMP].
#[no_mangle]
pub extern "C" fn solve_film(step: usize) -> i32 {
    let s = st();
    let (Some(m), Some(rc)) = (&s.model, recipe(&s.inp)) else { return -1 };
    let f = if step <= 1 { solve(m, &rc, 0..NW) } else { solve_coarse(m, &rc, step) };
    let fx = fluxes(m, &f);
    let o = &mut s.out;
    let hemi = solar_mean_hemi(m, &f);
    o[0] = solar_mean_paper(m, &f.r);
    o[1] = solar_mean(m, &f.r);
    o[2] = hemi;
    o[3] = window_emissivity(m, &f);
    o[4] = solar_mean(m, &f.sub);
    for i in 0..NW {
        o[8 + i] = f.r[i][ND - 1];
        o[8 + NW + i] = (0..ND).map(|j| f.r[i][j] * f.w[i][j]).sum();
        if let Some(b) = f.bulk.get(i) {
            o[8 + 2 * NW + i] = b.mus * (1.0 - b.g);
            o[8 + 3 * NW + i] = b.mua;
            o[8 + 4 * NW + i] = b.n_surf;
        }
    }
    let p = 8 + 5 * NW;
    o[p..p + NTEMP].copy_from_slice(&fx.emit);
    o[p + NTEMP..p + NTEMP + NPW * NTEMP].copy_from_slice(&fx.sky);
    // sunlight reaches a roof from many angles: use the mean of normal and hemispheric values
    s.solar_abs = 1.0 - 0.5 * (o[1] + hemi);
    s.fx = Some(fx);
    0
}
/// Replaces the solved film by a plain surface with a flat solar absorptance and long-wave emissivity.
#[no_mangle]
pub extern "C" fn use_plain(absorptance: f64, emissivity: f64) -> i32 {
    let s = st();
    let Some(m) = &s.model else { return -1 };
    let mut b = black(m);
    b.emit.iter_mut().chain(b.sky.iter_mut()).for_each(|v| *v *= emissivity);
    s.fx = Some(b);
    s.solar_abs = absorptance;
    0
}
/// inp: n rows of (air K, sun, water mm, wind, long-wave or NaN). out: surface temperature (K) and
/// cooling power at air temperature for each row. `u`, `room_k`: coupling to the room below.
#[no_mangle]
pub extern "C" fn weather(n: usize, u: f64, room_k: f64) -> i32 {
    let s = st();
    let (Some(m), Some(fx), Some(bk)) = (&s.model, &s.fx, &s.black) else { return -1 };
    if n * 5 > N_IN || n * 2 > N_OUT {
        return -2;
    }
    for i in 0..n {
        let q = &s.inp[5 * i..5 * i + 5];
        let w = Weather { air_k: q[0], sun: q[1], pw_mm: q[2], wind: q[3], lw: q[4] };
        s.out[2 * i] = balance(m, fx, bk, s.solar_abs, &w, u, room_k);
        s.out[2 * i + 1] = power_at_ambient(m, fx, bk, s.solar_abs, &w);
    }
    0
}
/// Monte Carlo at solar wavelength index `i`. out: R, A, substrate, number of photons stored, then per photon:
/// fate (0 out, 1 absorbed, 2 roof), number of points, x y z ... in um. Returns the used length.
#[no_mangle]
pub extern "C" fn photons(i: usize, n: usize, seed: u32, max_pts: usize) -> i32 {
    let s = st();
    let (Some(m), Some(rc)) = (&s.model, recipe(&s.inp)) else { return -1 };
    if i >= NW {
        return -1;
    }
    let b = bulk_at(m, &rc, i);
    let o = &mut s.out;
    let (mut p, mut stored) = (4, 0);
    let r = rt::mc(&b, &m.ang, rc.thickness_um, rc.substrate, n, seed as u64 + 1, |pts, fate| {
        let k = pts.len().min(max_pts);
        if p + 2 + 3 * k > N_OUT {
            return;
        }
        o[p] = match fate {
            Fate::Reflected => 0.0,
            Fate::Absorbed => 1.0,
            Fate::Substrate => 2.0,
        };
        o[p + 1] = k as f64;
        for (j, q) in pts[..k].iter().enumerate() {
            o[p + 2 + 3 * j..p + 5 + 3 * j].copy_from_slice(q);
        }
        p += 2 + 3 * k;
        stored += 1;
    });
    o[0] = r.r;
    o[1] = r.a;
    o[2] = r.sub;
    o[3] = stored as f64;
    p as i32
}
