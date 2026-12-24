//! From a paint recipe to bulk scattering properties at one wavelength.
//!
//! * Particles: lognormal *volume* distribution (median d50, geometric std sigma).
//! * Crowding: Percus-Yevick hard-sphere structure factor, local-monodisperse approximation.
//! * Porosity: a dry highly filled paint is a three-phase solid (pigment, binder, air).
use crate::complex::{c, C};
use crate::mie::mie;
use crate::quad::{gauss, legendre_all};
use std::f64::consts::PI;

#[derive(Clone, Copy, Debug)]
pub struct Filler {
    /// share of the dry solids volume
    pub share: f64,
    pub d50_um: f64,
    pub sigma: f64,
}

/// Actual volume fractions of the dry film.
#[derive(Clone, Copy, Debug)]
pub struct Packing {
    pub pigment: f64,
    pub binder: f64,
    pub air: f64,
}
/// `pvc` is the filler share of the solids (how papers quote "60 %"); `air` is the void fraction of the dry film.
pub fn packing(pvc: f64, air: f64) -> Packing {
    Packing { pigment: pvc * (1.0 - air), binder: (1.0 - pvc) * (1.0 - air), air }
}

/// Percus-Yevick static structure factor of hard spheres: y = q d, volume fraction f.
pub fn structure_factor(y: f64, f: f64) -> f64 {
    if f <= 0.0 {
        return 1.0;
    }
    let f = f.min(0.72);
    let den = (1.0 - f).powi(4);
    let a = (1.0 + 2.0 * f).powi(2) / den;
    if y < 0.05 {
        return 1.0 / a;
    }
    let b = -6.0 * f * (1.0 + f / 2.0).powi(2) / den;
    let g = f * a / 2.0;
    let (s, co) = y.sin_cos();
    let y2 = y * y;
    let gy = a * (s - y * co) / y2
        + b * (2.0 * y * s + (2.0 - y2) * co - 2.0) / (y2 * y)
        + g * (-y2 * y2 * co + 4.0 * ((3.0 * y2 - 6.0) * co + (y2 - 6.0) * y * s + 6.0)) / (y2 * y2 * y);
    1.0 / (1.0 + 24.0 * f * gy / y)
}

/// Two-phase Bruggeman mixing on permittivity; f1 is the fraction of phase 1.
pub fn bruggeman(n1: C, n2: C, f1: f64) -> C {
    let (e1, e2) = (n1 * n1, n2 * n2);
    let b = e1.scale(3.0 * f1 - 1.0) + e2.scale(2.0 - 3.0 * f1);
    let disc = (b * b + (e1 * e2).scale(8.0)).sqrt();
    let (p, q) = ((b + disc).scale(0.25), (b - disc).scale(0.25));
    // physical root: non-negative absorption, then the larger real part
    let e = if p.im < -1e-12 || (q.im > 1e-12 && q.im > p.im && p.re < 0.0) { q } else { p };
    e.sqrt()
}

pub struct Angles {
    pub mu: Vec<f64>,
    pub w: Vec<f64>,
}
impl Angles {
    pub fn new() -> Self {
        let (mut mu, mut w) = (vec![], vec![]);
        for &(n, a, b) in &[(22, -1.0, 0.5), (16, 0.5, 0.94), (14, 0.94, 0.998), (12, 0.998, 1.0)] {
            let (x, y) = gauss(n, a, b);
            mu.extend(x);
            w.extend(y);
        }
        Angles { mu, w }
    }
}
impl Default for Angles {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Clone, Debug, Default)]
pub struct Bulk {
    /// scattering and absorption coefficients, 1/um
    pub mus: f64,
    pub mua: f64,
    pub g: f64,
    /// Legendre moments of the phase function, chi[0] = 1
    pub chi: Vec<f64>,
    /// phase function on `Angles::mu`, with half its integral equal to 1
    pub phase: Vec<f64>,
    /// index used for refraction at the paint surface
    pub n_surf: f64,
}

pub const N_SIZES: usize = 11;

/// How air voids enter the scattering problem.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Voids {
    /// particles sit in a uniform binder-air mixture
    Blend,
    /// pigment and spherical pores both scatter inside solid binder
    Pores,
    /// two-phase textbook model: voids ignored
    Ignore,
}

/// `nk[i]` holds (index, weight) pairs for filler i: calcite is 2/3 ordinary + 1/3 extraordinary.
pub fn bulk(
    lam: f64,
    fillers: &[Filler],
    nk: &[Vec<(C, f64)>],
    binder: C,
    pack: Packing,
    ang: &Angles,
    n_chi: usize,
    voids: Voids,
    order: f64,
) -> Bulk {
    let pvc: f64 = fillers.iter().map(|f| f.share).sum::<f64>();
    let pack = if voids == Voids::Ignore { packing(pvc, 0.0) } else { pack };
    let air = c(1.0, 0.0);
    let gap = pack.binder + pack.air;
    let host = if voids != Voids::Pores && pack.air > 0.0 && gap > 0.0 { bruggeman(binder, air, pack.binder / gap) } else { binder };
    let nh = host.re.max(1.0);
    let k = 2.0 * PI * nh / lam;
    let na = ang.mu.len();
    let mut p = vec![0.0; na];
    let mut tmp = vec![0.0; na];
    let mut mua = 4.0 * PI * binder.im / lam * pack.binder;
    let ll = |n: f64| (n * n - 1.0) / (n * n + 2.0);
    let mut l = ll(nh) * gap;
    // pores are as large as the gaps between grains: same median size as the filler
    let pore = Filler { share: 0.0, d50_um: fillers.iter().map(|f| f.d50_um * f.share).sum::<f64>() / pvc.max(1e-12), sigma: 1.4 };
    let pore_nk = vec![(air, 1.0)];
    let mut all: Vec<(Filler, f64, &Vec<(C, f64)>)> =
        fillers.iter().zip(nk).filter(|(f, _)| f.share > 0.0).map(|(f, n)| (*f, pack.pigment * f.share / pvc, n)).collect();
    if voids == Voids::Pores && pack.air > 0.0 {
        all.push((pore, pack.air, &pore_nk));
        l = ll(nh) * pack.binder;
    }
    let crowd = if voids == Voids::Pores { pack.pigment + pack.air } else { pack.pigment };
    for (f, phi, idx) in all {
        let ls = f.sigma.max(1.0001).ln();
        let sizes: Vec<(f64, f64)> = if f.sigma < 1.02 {
            vec![(f.d50_um, 1.0)]
        } else {
            let z = |i: usize| -2.5 + 5.0 * i as f64 / (N_SIZES - 1) as f64;
            let t: f64 = (0..N_SIZES).map(|i| (-0.5 * z(i) * z(i)).exp()).sum();
            (0..N_SIZES).map(|i| (f.d50_um * (ls * z(i)).exp(), (-0.5 * z(i) * z(i)).exp() / t)).collect()
        };
        for &(n, wn) in idx.iter() {
            // crystals with negative real permittivity give a complex LL term; its real part is what refracts
            let e = n * n;
            l += phi * wn * ((e - c(1.0, 0.0)) / (e + c(2.0, 0.0))).re.clamp(-0.3, 0.9);
            let m = c(n.re / nh, n.im / nh);
            for &(d, wd) in &sizes {
                let r = 0.5 * d;
                let dens = phi * wn * wd / (4.0 / 3.0 * PI * r * r * r);
                let q = mie(k * r, m, &ang.mu, &mut tmp);
                mua += dens * PI * r * r * (q.qext - q.qsca).max(0.0);
                let s = dens * 2.0 * PI / (k * k);
                for j in 0..na {
                    let qd = 2.0 * k * d * (0.5 * (1.0 - ang.mu[j])).max(0.0).sqrt();
                    p[j] += s * tmp[j] * (1.0 - order + order * structure_factor(qd, crowd));
                }
            }
        }
    }
    let mus: f64 = p.iter().zip(&ang.w).map(|(a, b)| a * b).sum();
    let mut chi = vec![0.0; n_chi + 1];
    let mut pl = vec![0.0; n_chi + 1];
    if mus > 0.0 {
        for j in 0..na {
            legendre_all(n_chi, ang.mu[j], &mut pl);
            let v = p[j] * ang.w[j] / mus;
            chi.iter_mut().zip(&pl).for_each(|(c, l)| *c += v * l);
            p[j] *= 2.0 / mus;
        }
    }
    chi[0] = 1.0;
    let l = l.clamp(0.0, 0.8);
    let n_surf = ((1.0 + 2.0 * l) / (1.0 - l)).sqrt().max(1.0);
    Bulk { mus, mua, g: chi.get(1).copied().unwrap_or(0.0), chi, phase: p, n_surf }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn structure_factor_limits() {
        for &f in &[0.1, 0.3, 0.5] {
            // compressibility limit of the Percus-Yevick equation of state
            let s0 = (1.0f64 - f).powi(4) / (1.0f64 + 2.0 * f).powi(2);
            assert!((structure_factor(0.06, f) - s0).abs() < 2e-3 * (1.0 + s0));
            assert!((structure_factor(200.0, f) - 1.0).abs() < 0.03);
        }
        // first peak of dense hard spheres sits near q d = 7 with height about 2.8 at f = 0.49 (PY)
        let pk = (500..900).map(|i| structure_factor(i as f64 / 100.0, 0.49)).fold(0.0, f64::max);
        assert!(pk > 2.5 && pk < 3.1, "{pk}");
    }
    #[test]
    fn packing_conserves_volume_and_ratio() {
        for &pvc in &[0.2, 0.5, 0.6, 0.8] {
            let p = packing(pvc, 0.3);
            assert!((p.pigment + p.binder + p.air - 1.0).abs() < 1e-12);
            assert!((p.pigment / (p.pigment + p.binder) - pvc).abs() < 1e-12);
            assert!(p.air >= 0.0);
        }
    }
    #[test]
    fn bruggeman_limits() {
        let (a, b) = (c(1.49, 0.01), c(1.0, 0.0));
        assert!((bruggeman(a, b, 1.0) - a).abs() < 1e-9);
        assert!((bruggeman(a, b, 0.0) - b).abs() < 1e-9);
        let m = bruggeman(a, b, 0.5);
        assert!(m.re > 1.2 && m.re < 1.27 && m.im > 0.0);
    }
    #[test]
    fn ignoring_voids_means_no_air() {
        let (a, f) = (Angles::new(), [Filler { share: 0.6, d50_um: 0.5, sigma: 1.4 }]);
        let go = |air, v| bulk(0.55, &f, &[vec![(c(1.64, 0.0), 1.0)]], c(1.49, 0.0), packing(0.6, air), &a, 12, v, 0.5);
        let (two, zero, three) = (go(0.44, Voids::Ignore), go(0.0, Voids::Blend), go(0.44, Voids::Blend));
        assert!((two.mus / zero.mus - 1.0).abs() < 1e-12);
        assert!(three.mus > 2.0 * two.mus);
    }
    #[test]
    fn dilute_limit_is_plain_mie() {
        let a = Angles::new();
        let f = [Filler { share: 1e-4, d50_um: 1.0, sigma: 1.0 }];
        let b = bulk(0.55, &f, &[vec![(c(1.6, 0.0), 1.0)]], c(1.49, 0.0), packing(1e-4, 0.0), &a, 12, Voids::Blend, 1.0);
        let q = mie(PI * 1.49 / 0.55, c(1.6 / 1.49, 0.0), &[], &mut []);
        let want = 1e-4 * 1.5 * q.qsca / 1.0;
        assert!((b.mus / want - 1.0).abs() < 2e-3, "{} {}", b.mus, want);
        assert!((b.g - q.g).abs() < 2e-3);
    }
}
