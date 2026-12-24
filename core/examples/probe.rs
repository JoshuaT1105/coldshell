//! Prints solver values for the independent checks in tools/validate. Reads one command per line from
//! stdin and writes one JSON line per command, so the Python side never links to this code.
//!
//!   mie X M_RE M_IM                          -> [qext, qsca, g]
//!   pattern X M_RE M_IM MU...                -> [(|S1|^2+|S2|^2)/2 ...]
//!   sf QD PHI                                -> [S]
//!   mix RE1 IM1 RE2 IM2 F1                   -> [re, im] (Bruggeman index)
//!   slab G MUS MUA N THICK RHO               -> [R, sub] normal, [R, sub] hemispheric (Henyey-Greenstein)
//!   bulk I RECIPE                            -> mus, mua, g, n_surf, mu, w, phase, slab result
//!   film RECIPE                              -> summary and spectra; also selects the surface for `heat`
//!   plain ABSORPTANCE EMISSIVITY             -> selects a grey surface for `heat`
//!   heat AIR_K SUN PW_MM WIND LW U ROOM_K    -> [surface K, power, emitted at air T, sky absorbed]
//! RECIPE = thickness air substrate impurity order voids(0 blend, 1 ignore, 2 pores) then (id share d50 sigma)...
use coldshell_core::{complex::c, film::*, heat::*, mie::mie, optics::*, rt::*};
use std::io::{BufRead, Write};

fn recipe(v: &[f64]) -> Recipe {
    Recipe {
        thickness_um: v[0],
        air: v[1],
        substrate: v[2],
        impurity_k: v[3],
        order: v[4],
        voids: [Voids::Blend, Voids::Ignore, Voids::Pores][v[5] as usize],
        fillers: v[6..].chunks(4).map(|q| (q[0] as usize, q[1], q[2], q[3])).collect(),
    }
}
fn list(v: &[f64]) -> String {
    let s: Vec<String> = v.iter().map(|x| if x.is_finite() { format!("{x:.10e}") } else { "null".into() }).collect();
    format!("[{}]", s.join(","))
}
fn main() {
    // MODEL_BIN lets the sensitivity study feed in changed optical constants
    let path = std::env::var("MODEL_BIN").unwrap_or(concat!(env!("CARGO_MANIFEST_DIR"), "/../app/public/data/model.bin").into());
    let raw = std::fs::read(path).unwrap();
    let m = Model::new(&raw.chunks(8).map(|b| f64::from_le_bytes(b.try_into().unwrap())).collect::<Vec<_>>());
    let bk = black(&m);
    let (mut fx, mut ab) = (black(&m), 0.0);
    let out = std::io::stdout();
    let mut out = std::io::BufWriter::new(out.lock());
    for line in std::io::stdin().lock().lines() {
        let line = line.unwrap();
        let mut it = line.split_whitespace();
        let Some(cmd) = it.next() else { continue };
        let v: Vec<f64> = it.map(|s| s.parse().unwrap()).collect();
        let s = match cmd {
            "mie" => {
                let r = mie(v[0], c(v[1], v[2]), &[], &mut []);
                list(&[r.qext, r.qsca, r.g])
            }
            "pattern" => {
                let mut i = vec![0.0; v.len() - 3];
                mie(v[0], c(v[1], v[2]), &v[3..], &mut i);
                list(&i)
            }
            "sf" => list(&[structure_factor(v[0], v[1])]),
            "mix" => {
                let r = bruggeman(c(v[0], v[1]), c(v[2], v[3]), v[4]);
                list(&[r.re, r.im])
            }
            "slab" => {
                let b = Bulk { mus: v[1], mua: v[2], g: v[0], chi: (0..=N_CHI).map(|l| v[0].powi(l as i32)).collect(), phase: vec![], n_surf: v[3] };
                let r = slab(&b, v[4], v[5]);
                let (n, h) = (r.normal(), r.hemi());
                list(&[n.0, n.1, h.0, h.1])
            }
            "bulk" => {
                let (i, r) = (v[0] as usize, recipe(&v[1..]));
                let b = bulk_at(&m, &r, i);
                let q = slab(&b, r.thickness_um, if i < NS { r.substrate } else { 0.1 });
                let (n, h) = (q.normal(), q.hemi());
                format!("{{\"lam\":{},\"mus\":{:e},\"mua\":{:e},\"g\":{},\"n\":{},\"mu\":{},\"w\":{},\"phase\":{},\"slab\":{}}}", m.lam[i], b.mus, b.mua, b.g, b.n_surf, list(&m.ang.mu), list(&m.ang.w), list(&b.phase), list(&[n.0, n.1, h.0, h.1]))
            }
            "film" => {
                let f = solve(&m, &recipe(&v), 0..NW);
                fx = fluxes(&m, &f);
                let hemi: Vec<f64> = (0..NW).map(|i| (0..ND).map(|j| f.r[i][j] * f.w[i][j]).sum()).collect();
                ab = 1.0 - 0.5 * (solar_mean(&m, &f.r) + solar_mean_hemi(&m, &f));
                let col = |g: &dyn Fn(usize) -> f64| list(&(0..NW).map(g).collect::<Vec<_>>());
                format!("{{\"r_paper\":{},\"solar_abs\":{ab},\"window\":{},\"to_roof\":{},\"r\":{},\"r_hemi\":{},\"sub\":{},\"mus\":{},\"mua\":{},\"g\":{},\"n\":{}}}",
                    solar_mean_paper(&m, &f.r), window_emissivity(&m, &f), solar_mean(&m, &f.sub), col(&|i| f.r[i][ND - 1]), list(&hemi), col(&|i| f.sub[i][ND - 1]),
                    col(&|i| f.bulk[i].mus), col(&|i| f.bulk[i].mua), col(&|i| f.bulk[i].g), col(&|i| f.bulk[i].n_surf))
            }
            "plain" => {
                fx = black(&m);
                fx.emit.iter_mut().chain(fx.sky.iter_mut()).for_each(|x| *x *= v[1]);
                ab = v[0];
                "[]".into()
            }
            "heat" => {
                let w = Weather { air_k: v[0], sun: v[1], pw_mm: v[2], wind: v[3], lw: v[4] };
                list(&[balance(&m, &fx, &bk, ab, &w, v[5], v[6]), power_at_ambient(&m, &fx, &bk, ab, &w), fx.emit_at(v[0]), sky_absorbed(&m, &fx, &bk, &w)])
            }
            _ => panic!("unknown command {cmd}"),
        };
        writeln!(out, "{s}").unwrap();
    }
}
