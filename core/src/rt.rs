//! Radiative transfer in one refracting slab on a diffuse substrate.
//!
//! `slab` is the deterministic adding-doubling solver (van de Hulst; Prahl 1995).
//! `mc` is an independent photon-by-photon Monte Carlo used to check it and to draw the light paths.
use crate::optics::{Angles, Bulk};
use crate::quad::{gauss, legendre_all, radau};
use std::f64::consts::PI;

pub const NQ: usize = 16;
pub const N_CHI: usize = 13;
type M = [[f64; NQ]; NQ];
const Z: M = [[0.0; NQ]; NQ];

fn mul(a: &M, b: &M) -> M {
    let mut r = Z;
    for i in 0..NQ {
        for k in 0..NQ {
            let v = a[i][k];
            for j in 0..NQ {
                r[i][j] += v * b[k][j];
            }
        }
    }
    r
}
fn add(a: &M, b: &M, s: f64) -> M {
    let mut r = *a;
    for i in 0..NQ {
        for j in 0..NQ {
            r[i][j] += s * b[i][j];
        }
    }
    r
}
fn ident() -> M {
    let mut r = Z;
    for i in 0..NQ {
        r[i][i] = 1.0;
    }
    r
}
/// Gauss-Jordan inverse with partial pivoting.
fn inv(a: &M) -> M {
    let mut a = *a;
    let mut b = ident();
    for i in 0..NQ {
        let mut p = i;
        for r in i + 1..NQ {
            if a[r][i].abs() > a[p][i].abs() {
                p = r;
            }
        }
        a.swap(i, p);
        b.swap(i, p);
        let d = 1.0 / a[i][i];
        for j in 0..NQ {
            a[i][j] *= d;
            b[i][j] *= d;
        }
        let (ai, bi) = (a[i], b[i]);
        for r in 0..NQ {
            if r != i {
                let f = a[r][i];
                for j in 0..NQ {
                    a[r][j] -= f * ai[j];
                    b[r][j] -= f * bi[j];
                }
            }
        }
    }
    b
}

/// Unpolarised Fresnel reflectance from inside (index n) to air, at internal cosine mu.
pub fn fresnel_out(n: f64, mu: f64) -> f64 {
    let s2 = n * n * (1.0 - mu * mu);
    if s2 >= 1.0 {
        return 1.0;
    }
    let ct = (1.0 - s2).sqrt();
    let rs = (n * mu - ct) / (n * mu + ct);
    let rp = (mu - n * ct) / (mu + n * ct);
    0.5 * (rs * rs + rp * rp)
}

/// Results for light arriving from air, at each internal direction that connects to air.
pub struct Slab {
    /// external cosine, hemispherical weight (sums to 1), reflectance, fraction absorbed by the substrate
    pub mu_ext: Vec<f64>,
    pub w_hemi: Vec<f64>,
    pub r: Vec<f64>,
    pub sub: Vec<f64>,
}
impl Slab {
    /// Normal incidence is always the last node.
    pub fn normal(&self) -> (f64, f64) {
        (*self.r.last().unwrap(), *self.sub.last().unwrap())
    }
    pub fn hemi(&self) -> (f64, f64) {
        let f = |v: &Vec<f64>| v.iter().zip(&self.w_hemi).map(|(a, b)| a * b).sum();
        (f(&self.r), f(&self.sub))
    }
}

/// thickness in um; `rho` is the diffuse reflectance of the substrate in optical contact.
pub fn slab(b: &Bulk, thick: f64, rho: f64) -> Slab {
    let n = b.n_surf.max(1.0005);
    let muc = (1.0 - 1.0 / (n * n)).sqrt();
    let h = NQ / 2;
    let (mut mu, mut w) = gauss(h, 0.0, muc);
    let (x2, w2) = radau(NQ - h, muc, 1.0);
    mu.extend(x2);
    w.extend(w2);

    // delta-M scaling removes the sharp forward peak
    let l = N_CHI - 1;
    let f = b.chi.get(N_CHI).copied().unwrap_or(0.0).clamp(0.0, 0.999);
    let mus = b.mus * (1.0 - f);
    let ext = mus + b.mua;
    let tau = ext * thick;
    let om = if ext > 0.0 { mus / ext } else { 0.0 };

    let (mut pp, mut pm) = (Z, Z);
    let mut leg = vec![[0.0; N_CHI]; NQ];
    for i in 0..NQ {
        legendre_all(l, mu[i], &mut leg[i]);
    }
    for i in 0..NQ {
        for j in 0..NQ {
            let mut sgn = 1.0;
            for k in 0..=l {
                let t = (2 * k + 1) as f64 * (b.chi[k] - f) / (1.0 - f) * leg[i][k] * leg[j][k];
                pp[i][j] += t;
                pm[i][j] += sgn * t;
                sgn = -sgn;
            }
        }
    }
    let id = ident();
    let (mut r, mut t);
    if tau < 1e-12 {
        r = Z;
        t = id;
    } else {
        let nd = (tau / (0.5 * mu[0])).log2().ceil().max(0.0) as i32;
        let dt = tau / 2f64.powi(nd);
        let (mut a, mut bb) = (Z, Z);
        for i in 0..NQ {
            let s = 0.5 * dt / mu[i];
            for j in 0..NQ {
                a[i][j] = -s * 0.5 * om * pp[i][j] * w[j];
                bb[i][j] = s * 0.5 * om * pm[i][j] * w[j];
            }
            a[i][i] += s;
        }
        // diamond initialisation
        let ia = inv(&add(&id, &a, 1.0));
        let bia = mul(&bb, &ia);
        let g = inv(&add(&add(&id, &a, 1.0), &mul(&bia, &bb), -1.0));
        r = mul(&g, &bia);
        r.iter_mut().flatten().for_each(|v| *v *= 2.0);
        t = add(&id, &id, -2.0);
        t = add(&t, &g, 2.0);
        for _ in 0..nd {
            let m = inv(&add(&id, &mul(&r, &r), -1.0));
            let tm = mul(&t, &m);
            r = add(&r, &mul(&mul(&tm, &r), &t), 1.0);
            t = mul(&tm, &t);
        }
    }
    // Lambertian substrate below
    let mut rb = Z;
    for i in 0..NQ {
        for j in 0..NQ {
            rb[i][j] = 2.0 * mu[j] * w[j] * rho;
        }
    }
    let m = inv(&add(&id, &mul(&r, &rb), -1.0));
    let down = mul(&m, &t); // radiance reaching the substrate per incident radiance at the top
    let rt = add(&r, &mul(&t, &mul(&rb, &down)), 1.0);
    // refracting top surface
    let fr: Vec<f64> = mu.iter().map(|&u| fresnel_out(n, u)).collect();
    let mut rf = rt;
    for i in 0..NQ {
        for j in 0..NQ {
            rf[i][j] *= fr[j];
        }
    }
    let up = mul(&inv(&add(&id, &rf, -1.0)), &rt); // upward radiance at the top per source radiance
    let mut out = Slab { mu_ext: vec![], w_hemi: vec![], r: vec![], sub: vec![] };
    for j in h..NQ {
        let s = (1.0 - fr[j]) / (mu[j] * w[j]);
        let (mut re, mut sb) = (fr[j], 0.0);
        for i in 0..NQ {
            let u = up[i][j] * s;
            re += mu[i] * w[i] * (1.0 - fr[i]) * u;
        }
        for i in 0..NQ {
            let mut d = down[i][j] * s;
            for k in 0..NQ {
                d += down[i][k] * fr[k] * up[k][j] * s;
            }
            sb += (1.0 - rho) * mu[i] * w[i] * d;
        }
        out.mu_ext.push((1.0 - n * n * (1.0 - mu[j] * mu[j])).max(0.0).sqrt());
        out.w_hemi.push(2.0 * n * n * mu[j] * w[j]);
        out.r.push(re);
        out.sub.push(sb);
    }
    out
}

/// Small deterministic generator (xorshift64*), so every run is reproducible.
pub struct Rng(pub u64);
impl Rng {
    pub fn f(&mut self) -> f64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545F4914F6CDD1D) >> 11) as f64 / (1u64 << 53) as f64
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Fate {
    Reflected,
    Absorbed,
    Substrate,
}
pub struct McResult {
    pub r: f64,
    pub a: f64,
    pub sub: f64,
}
/// Traces photons at normal incidence. `path` is called with each photon's points (um, z down) and fate.
pub fn mc(b: &Bulk, ang: &Angles, thick: f64, rho: f64, n_ph: usize, seed: u64, mut path: impl FnMut(&[[f64; 3]], Fate)) -> McResult {
    let n = b.n_surf;
    let mut rng = Rng(seed | 1);
    // inverse CDF: trapezoid between the quadrature nodes
    let mut cdf = vec![0.0];
    let mut xs = vec![-1.0];
    let mut acc = 0.0;
    for j in 0..ang.mu.len() {
        let hi = xs[j] + ang.w[j]; // Gauss weights partition the interval around each node
        acc += 0.5 * b.phase[j] * ang.w[j];
        xs.push(hi);
        cdf.push(acc);
    }
    let ext = b.mus + b.mua;
    let r0 = fresnel_out(n, 1.0);
    let mut tally = [0usize; 3];
    let mut pts: Vec<[f64; 3]> = vec![];
    for _ in 0..n_ph {
        pts.clear();
        pts.push([0.0, 0.0, 0.0]);
        let mut p = [0.0f64; 3];
        let mut d = [0.0f64, 0.0, 1.0];
        let fate = if rng.f() < r0 {
            Fate::Reflected
        } else {
            loop {
                let mut s = if ext > 0.0 { -(1.0 - rng.f()).ln() / ext } else { f64::INFINITY };
                let mut done = None;
                loop {
                    let to = if d[2] > 0.0 { (thick - p[2]) / d[2] } else if d[2] < 0.0 { -p[2] / d[2] } else { f64::INFINITY };
                    let st = s.min(to);
                    for i in 0..3 {
                        p[i] += d[i] * st;
                    }
                    if s < to {
                        break;
                    }
                    s -= to;
                    if d[2] < 0.0 {
                        p[2] = 0.0;
                        pts.push(p);
                        if rng.f() >= fresnel_out(n, -d[2]) {
                            done = Some(Fate::Reflected);
                            break;
                        }
                        d[2] = -d[2];
                    } else {
                        p[2] = thick;
                        pts.push(p);
                        if rng.f() >= rho {
                            done = Some(Fate::Substrate);
                            break;
                        }
                        let u = rng.f().sqrt();
                        let ph = 2.0 * PI * rng.f();
                        let sn = (1.0 - u * u).sqrt();
                        d = [sn * ph.cos(), sn * ph.sin(), -u];
                    }
                }
                if let Some(f) = done {
                    break f;
                }
                pts.push(p);
                if rng.f() * ext >= b.mus {
                    break Fate::Absorbed;
                }
                let v = rng.f() * acc;
                let i = cdf.partition_point(|&q| q <= v).clamp(1, cdf.len() - 1);
                let ct: f64 = (xs[i - 1] + (xs[i] - xs[i - 1]) * (v - cdf[i - 1]) / (cdf[i] - cdf[i - 1]).max(1e-300)).clamp(-1.0, 1.0);
                let sn = (1.0 - ct * ct).sqrt();
                let ph = 2.0 * PI * rng.f();
                let (cp, sp) = (ph.cos(), ph.sin());
                d = if d[2].abs() > 0.99999 {
                    [sn * cp, sn * sp, ct * d[2].signum()]
                } else {
                    let q = (1.0 - d[2] * d[2]).sqrt();
                    [
                        sn * (d[0] * d[2] * cp - d[1] * sp) / q + d[0] * ct,
                        sn * (d[1] * d[2] * cp + d[0] * sp) / q + d[1] * ct,
                        -sn * cp * q + d[2] * ct,
                    ]
                };
            }
        };
        tally[fate as usize] += 1;
        path(&pts, fate);
    }
    let t = n_ph as f64;
    McResult { r: tally[0] as f64 / t, a: tally[1] as f64 / t, sub: tally[2] as f64 / t }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn hg(g: f64, mus: f64, mua: f64, n: f64, a: &Angles) -> Bulk {
        let phase = a.mu.iter().map(|u| (1.0 - g * g) / (1.0 + g * g - 2.0 * g * u).powf(1.5)).collect();
        Bulk { mus, mua, g, chi: (0..=N_CHI).map(|l| g.powi(l as i32)).collect(), phase, n_surf: n }
    }
    #[test]
    fn van_de_hulst_table_matched_slab() {
        // van de Hulst (1980) Table 35, as reproduced by Prahl: HG g=0.75, albedo 0.9, tau 2, index matched:
        // R = 0.09739, T = 0.66096 for normal incidence
        let a = Angles::new();
        let s = slab(&hg(0.75, 0.9, 0.1, 1.0, &a), 2.0, 0.0);
        let (r, t) = s.normal();
        assert!((r - 0.09739).abs() < 1e-3, "R {r}");
        assert!((t - 0.66096).abs() < 2e-3, "T {t}");
    }
    #[test]
    fn energy_is_conserved() {
        let a = Angles::new();
        for &(g, tau, n, rho) in &[(0.0, 1.0, 1.0, 0.0), (0.6, 50.0, 1.5, 0.2), (0.85, 400.0, 1.4, 0.5)] {
            let s = slab(&hg(g, 1.0, 0.0, n, &a), tau, rho);
            for (r, t) in s.r.iter().zip(&s.sub) {
                assert!((r + t - 1.0).abs() < 1e-6, "g{g} tau{tau}: {r} + {t}");
            }
            assert!((s.w_hemi.iter().sum::<f64>() - 1.0).abs() < 1e-9);
        }
    }
    #[test]
    fn monte_carlo_agrees_with_adding_doubling() {
        let a = Angles::new();
        for &(g, mus, mua, th, n, rho) in &[(0.75, 0.9, 0.1, 2.0, 1.0, 0.0), (0.5, 1.0, 0.002, 30.0, 1.45, 0.3), (0.0, 1.0, 0.01, 8.0, 1.3, 0.0)] {
            let b = hg(g, mus, mua, n, &a);
            let (r, t) = slab(&b, th, rho).normal();
            let m = mc(&b, &a, th, rho, 200_000, 7, |_, _| {});
            assert!((r - m.r).abs() < 6e-3, "R {r} {}", m.r);
            assert!((t - m.sub).abs() < 6e-3, "T {t} {}", m.sub);
        }
    }
}
