//! Radiation to and from the sky, and the roof temperature that balances every heat flow.
use crate::film::{Film, Model, ND, NPW, NS, NT};

const C1: f64 = 1.191042972e8;
const C2: f64 = 1.438776877e4;
pub const SIGMA: f64 = 5.670374419e-8;

/// Spectral radiance, W m-2 sr-1 um-1.
pub fn planck(lam: f64, t: f64) -> f64 {
    C1 / lam.powi(5) / ((C2 / (lam * t)).exp() - 1.0)
}

/// Emitted and absorbed long-wave fluxes tabulated against temperature, so that a whole
/// climate can be solved quickly.
pub struct Fluxes {
    pub emit: Vec<f64>,
    /// [pw][temperature]
    pub sky: Vec<f64>,
}
pub const T0: f64 = 220.0;
pub const DT: f64 = 4.0;
pub const NTEMP: usize = 41; // 220 K to 380 K

pub fn fluxes(m: &Model, f: &Film) -> Fluxes {
    let pi = std::f64::consts::PI;
    let lam = &m.lam[NS..];
    let off = f.r.len() - NT;
    let eh: Vec<f64> = (0..NT).map(|i| 1.0 - (0..ND).map(|j| f.r[off + i][j] * f.w[off + i][j]).sum::<f64>()).collect();
    // absorbed sky fraction per wavelength and water column, integrated over directions
    let mut ab = vec![0.0; NPW * NT];
    for p in 0..NPW {
        for i in 0..NT {
            let (z, b) = (m.sky_zen[p * NT + i], m.sky_b[p * NT + i]);
            ab[p * NT + i] = (0..ND)
                .map(|j| {
                    let mu = f.mu[off + i][j].max(0.02);
                    f.w[off + i][j] * (1.0 - f.r[off + i][j]) * (1.0 - (1.0 - z).powf(mu.powf(-b)))
                })
                .sum();
        }
    }
    let mut out = Fluxes { emit: vec![], sky: vec![0.0; NPW * NTEMP] };
    for k in 0..NTEMP {
        let t = T0 + DT * k as f64;
        let bb: Vec<f64> = (0..NT).map(|i| pi * planck(lam[i], t) * m.wt[i]).collect();
        let far = (SIGMA * t.powi(4) - bb.iter().sum::<f64>()).max(0.0);
        out.emit.push(bb.iter().zip(&eh).map(|(a, b)| a * b).sum::<f64>() + far * eh[NT - 1]);
        for p in 0..NPW {
            out.sky[p * NTEMP + k] =
                bb.iter().zip(&ab[p * NT..]).map(|(a, b)| a * b).sum::<f64>() + far * eh[NT - 1] * m.sky_far[p];
        }
    }
    out
}

/// Quartic-smooth interpolation in temperature: flux / T^4 is close to linear.
fn at(v: &[f64], t: f64) -> f64 {
    let x = ((t - T0) / DT).clamp(0.0, NTEMP as f64 - 1.000001);
    let i = x as usize;
    let g = |j: usize| v[j] / (T0 + DT * j as f64).powi(4);
    (g(i) + (g(i + 1) - g(i)) * (x - i as f64)) * t.powi(4)
}
impl Fluxes {
    pub fn emit_at(&self, t: f64) -> f64 {
        at(&self.emit, t)
    }
    pub fn sky_at(&self, m: &Model, t: f64, pw: f64) -> f64 {
        let q = pw.clamp(m.pw[0], m.pw[NPW - 1]);
        let i = (1..NPW - 1).filter(|&i| m.pw[i] <= q).count();
        let f = (q - m.pw[i]) / (m.pw[i + 1] - m.pw[i]);
        (1.0 - f) * at(&self.sky[i * NTEMP..(i + 1) * NTEMP], t) + f * at(&self.sky[(i + 1) * NTEMP..(i + 2) * NTEMP], t)
    }
}

/// Fluxes of an ideal black surface, used to read cloudiness out of a measured sky flux.
pub fn black(m: &Model) -> Fluxes {
    let n = m.lam.len();
    let mut mu = [0.0; ND];
    let mut w = [0.0; ND];
    let (x, y) = crate::quad::gauss(ND, 0.0, 1.0);
    for j in 0..ND {
        mu[j] = x[j];
        w[j] = 2.0 * x[j] * y[j];
    }
    fluxes(m, &Film { r: vec![[0.0; ND]; n], sub: vec![], mu: vec![mu; n], w: vec![w; n], bulk: vec![] })
}

#[derive(Clone, Copy, Debug)]
pub struct Weather {
    pub air_k: f64,
    /// sunlight on the roof, W/m2
    pub sun: f64,
    pub pw_mm: f64,
    /// wind 10 m above ground, m/s
    pub wind: f64,
    /// measured downwelling long-wave flux, W/m2; NaN means a clear sky
    pub lw: f64,
}
/// Convection coefficient, W m-2 K-1: Watmuff et al. 1977 with wind scaled from 10 m to 2 m (1/5 power law).
pub fn convection(wind10: f64) -> f64 {
    2.8 + 3.0 * wind10 * 0.2f64.powf(0.2)
}
/// Long-wave flux absorbed from the sky. Clouds close the window: a measured flux above the
/// clear-sky value sets an effective cloud share, which radiates like a black body at air temperature.
pub fn sky_absorbed(m: &Model, fx: &Fluxes, bk: &Fluxes, w: &Weather) -> f64 {
    let clear = fx.sky_at(m, w.air_k, w.pw_mm);
    if w.lw.is_nan() {
        return clear;
    }
    let (lo, hi) = (bk.sky_at(m, w.air_k, w.pw_mm), bk.emit_at(w.air_k));
    let c = ((w.lw - lo) / (hi - lo)).clamp(0.0, 1.0);
    clear + c * (fx.emit_at(w.air_k) - clear)
}
/// Surface temperature where all heat flows cancel. `u` (W m-2 K-1) couples the roof to a room at `room_k`;
/// u = 0 is a perfectly insulated test panel.
pub fn balance(m: &Model, fx: &Fluxes, bk: &Fluxes, solar_abs: f64, w: &Weather, u: f64, room_k: f64) -> f64 {
    let h = convection(w.wind);
    let gain = sky_absorbed(m, fx, bk, w) + solar_abs * w.sun + h * w.air_k + u * room_k;
    let mut t = w.air_k;
    for _ in 0..12 {
        let e = fx.emit_at(t);
        let dt = (gain - e - (h + u) * t) / (4.0 * e / t + h + u);
        t += dt;
        if dt.abs() < 1e-4 {
            break;
        }
    }
    t
}
/// Cooling power available while the surface is held at air temperature.
pub fn power_at_ambient(m: &Model, fx: &Fluxes, bk: &Fluxes, solar_abs: f64, w: &Weather) -> f64 {
    fx.emit_at(w.air_k) - sky_absorbed(m, fx, bk, w) - solar_abs * w.sun
}

#[cfg(test)]
mod tests {
    use super::*;
    fn model() -> Model {
        let b = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../app/public/data/model.bin")).unwrap();
        Model::new(&b.chunks(8).map(|c| f64::from_le_bytes(c.try_into().unwrap())).collect::<Vec<_>>())
    }
    #[test]
    fn black_body_obeys_stefan_boltzmann() {
        let m = model();
        let b = black(&m);
        for t in [250.0, 288.0, 303.15, 340.0] {
            assert!((b.emit_at(t) / (SIGMA * t.powi(4)) - 1.0).abs() < 2e-3);
        }
    }
    #[test]
    fn clear_sky_flux_matches_lowtran_runs() {
        // downwelling flux of the full LOWTRAN7 runs at 303.15 K (data/sky/README.md)
        let m = model();
        let b = black(&m);
        for (pw, want) in [(2.0, 299.7), (5.0, 321.3), (10.0, 339.4), (20.0, 365.3), (30.0, 388.4), (40.0, 408.8), (50.0, 425.7), (60.0, 439.1)] {
            let got = b.sky_at(&m, 303.15, pw);
            assert!((got - want).abs() < 4.0, "PW {pw}: {got} vs {want}");
        }
    }
    #[test]
    fn overcast_or_isolated_surface_sits_at_air_temperature() {
        let m = model();
        let b = black(&m);
        let w = Weather { air_k: 300.0, sun: 0.0, pw_mm: 20.0, wind: 2.0, lw: SIGMA * 300f64.powi(4) };
        assert!((balance(&m, &b, &b, 0.0, &w, 0.0, 0.0) - 300.0).abs() < 0.05);
        let clear = balance(&m, &b, &b, 0.0, &Weather { lw: f64::NAN, ..w }, 0.0, 0.0);
        assert!(clear < 298.0);
    }
    #[test]
    fn coarse_solve_tracks_full_solve() {
        use crate::{film::*, optics::Voids};
        let m = model();
        for (fill, thick, air) in [((0, 0.6, 0.7, 1.6), 300.0, 0.4), ((2, 0.2, 0.25, 1.4), 200.0, 0.269)] {
            let r = Recipe { fillers: vec![fill], air, thickness_um: thick, substrate: 0.2, impurity_k: 1e-7, voids: Voids::Blend, order: 0.5 };
            let (a, b) = (solve(&m, &r, 0..NW), solve_coarse(&m, &r, 4));
            assert!((solar_mean(&m, &a.r) - solar_mean(&m, &b.r)).abs() < 5e-3);
            let (fa, fb) = (fluxes(&m, &a), fluxes(&m, &b));
            assert!((fa.emit_at(300.0) - fb.emit_at(300.0)).abs() < 2.0);
        }
    }
    #[test]
    fn matches_published_reflectance_without_tuning() {
        // Li et al. 2020 and 2021 (CaCO3 and BaSO4 acrylic paints); see docs/VALIDATION.md
        use crate::{film::*, optics::Voids};
        let m = model();
        let mut se = 0.0;
        let cases = [
            (1, 0.513, 1.375, 200.0, 0.1, 0.958), (1, 0.513, 1.375, 224.0, 0.1, 0.962), (1, 0.513, 1.375, 280.0, 0.1, 0.968), (1, 0.513, 1.375, 400.0, 0.0, 0.981),
            (0, 0.675, 1.25, 98.0, 0.1, 0.889), (0, 0.675, 1.25, 131.0, 0.1, 0.934), (0, 0.675, 1.25, 177.0, 0.1, 0.951), (0, 0.675, 1.25, 400.0, 0.0, 0.955),
        ];
        for (id, d, s, t, sub, want) in cases {
            let r = Recipe { fillers: vec![(id, 0.6, d, s)], air: 0.438, thickness_um: t, substrate: sub, impurity_k: 0.0, voids: Voids::Blend, order: 0.5 };
            let got = solar_mean_paper(&m, &solve(&m, &r, 0..NS).r);
            assert!((got - want).abs() < 0.03, "{id} {t}: {got} vs {want}");
            se += (got - want) * (got - want);
        }
        assert!((se / 8.0f64).sqrt() < 0.015);
    }
}
