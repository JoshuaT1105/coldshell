//! Lorenz-Mie scattering by a homogeneous sphere (Bohren & Huffman 1983, with a
//! downward recurrence for the logarithmic derivative).
use crate::complex::{c, C};

pub struct Mie {
    pub qext: f64,
    pub qsca: f64,
    pub g: f64,
}

/// `x` size parameter in the host, `m` = n_particle / n_host with Im(m) >= 0 for absorption.
/// If `mu` is non-empty, `i_out` receives (|S1|^2+|S2|^2)/2 at each cosine.
pub fn mie(x: f64, m: C, mu: &[f64], i_out: &mut [f64]) -> Mie {
    if x < 1e-9 {
        i_out.iter_mut().for_each(|v| *v = 0.0);
        return Mie { qext: 0.0, qsca: 0.0, g: 0.0 };
    }
    let nstop = (x + 4.05 * x.cbrt() + 2.0).ceil().max(3.0) as usize;
    let mx = m.scale(x);
    // start well above |mx|: a fixed margin loses accuracy for large, weakly absorbing spheres
    let nmx = nstop.max(mx.abs() as usize) + 16 + (8.0 * mx.abs().cbrt()) as usize;
    let mut d = vec![C::default(); nmx + 1];
    for n in (1..=nmx).rev() {
        let r = c(n as f64, 0.0) / mx;
        d[n - 1] = r - c(1.0, 0.0) / (d[n] + r);
    }
    // psi by downward recurrence too (upward loses accuracy for n > x)
    let mut dr = vec![0.0f64; nmx.max(nstop + 40) + 1];
    for n in (1..dr.len()).rev() {
        let r = n as f64 / x;
        dr[n - 1] = r - 1.0 / (dr[n] + r);
    }
    let (mut chi0, mut chi1) = (-x.sin(), x.cos());
    let mut psi1 = x.sin();
    let (mut qe, mut qs, mut gs) = (0.0, 0.0, 0.0);
    let (mut a0, mut b0) = (C::default(), C::default());
    let na = mu.len();
    let mut s = vec![[0.0f64; 4]; na];
    let mut pi0 = vec![0.0f64; na];
    let mut pi1 = vec![1.0f64; na];
    for n in 1..=nstop {
        let nf = n as f64;
        let chi = (2.0 * nf - 1.0) * chi1 / x - chi0;
        let psi = psi1 / (dr[n] + nf / x);
        let (xi, xi1) = (c(psi, -chi), c(psi1, -chi1));
        let da = d[n] / m + c(nf / x, 0.0);
        let db = m * d[n] + c(nf / x, 0.0);
        let a = (da.scale(psi) - c(psi1, 0.0)) / (da * xi - xi1);
        let b = (db.scale(psi) - c(psi1, 0.0)) / (db * xi - xi1);
        qe += (2.0 * nf + 1.0) * (a.re + b.re);
        qs += (2.0 * nf + 1.0) * (a.norm_sqr() + b.norm_sqr());
        gs += (2.0 * nf + 1.0) / (nf * (nf + 1.0)) * (a * b.conj()).re;
        if n > 1 {
            gs += (nf - 1.0) * (nf + 1.0) / nf * ((a0 * a.conj()).re + (b0 * b.conj()).re);
        }
        let f = (2.0 * nf + 1.0) / (nf * (nf + 1.0));
        for j in 0..na {
            let u = mu[j];
            let p = pi1[j];
            let t = nf * u * p - (nf + 1.0) * pi0[j];
            let v = &mut s[j];
            v[0] += f * (a.re * p + b.re * t);
            v[1] += f * (a.im * p + b.im * t);
            v[2] += f * (a.re * t + b.re * p);
            v[3] += f * (a.im * t + b.im * p);
            let pn = ((2.0 * nf + 1.0) * u * p - (nf + 1.0) * pi0[j]) / nf;
            pi0[j] = p;
            pi1[j] = pn;
        }
        a0 = a;
        b0 = b;
        chi0 = chi1;
        chi1 = chi;
        psi1 = psi;
    }
    for j in 0..na {
        let v = s[j];
        i_out[j] = 0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + v[3] * v[3]);
    }
    let k = 2.0 / (x * x);
    Mie { qext: k * qe, qsca: k * qs, g: if qs > 0.0 { 2.0 * gs / qs } else { 0.0 } }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::quad::gauss;

    #[test]
    fn bohren_huffman_reference_sphere() {
        // Bohren & Huffman appendix A: m = 1.55, radius 0.525 um, wavelength 0.6328 um
        let x = 2.0 * std::f64::consts::PI * 0.525 / 0.6328;
        let r = mie(x, c(1.55, 0.0), &[], &mut []);
        assert!((r.qext - 3.10543).abs() < 1e-4, "{}", r.qext);
        assert!((r.qsca - 3.10543).abs() < 1e-4);
        assert!((r.g - 0.63314).abs() < 1e-4, "{}", r.g);
    }

    #[test]
    fn rayleigh_limit() {
        let (x, m) = (0.01, 1.5f64);
        let k = (m * m - 1.0) / (m * m + 2.0);
        let want = 8.0 / 3.0 * x * x * x * x * k * k;
        let r = mie(x, c(m, 0.0), &[], &mut []);
        assert!((r.qsca / want - 1.0).abs() < 1e-3, "{} {}", r.qsca, want);
    }

    #[test]
    fn angular_pattern_integrates_to_qsca_and_g() {
        let (mu, w) = gauss(200, -1.0, 1.0);
        for &(x, m) in &[(0.5, c(1.3, 0.0)), (5.0, c(1.6, 0.01)), (40.0, c(1.1, 0.001))] {
            let mut i = vec![0.0; mu.len()];
            let r = mie(x, m, &mu, &mut i);
            let s: f64 = i.iter().zip(&w).map(|(a, b)| a * b).sum();
            let sg: f64 = i.iter().zip(&w).zip(&mu).map(|((a, b), u)| a * b * u).sum();
            assert!((2.0 / (x * x) * s / r.qsca - 1.0).abs() < 1e-6);
            assert!((sg / s - r.g).abs() < 1e-6);
            assert!(r.qext >= r.qsca - 1e-12);
        }
    }
}
