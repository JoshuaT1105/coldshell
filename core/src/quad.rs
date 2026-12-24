//! Gauss-Legendre and Gauss-Radau quadrature, Legendre polynomials.
use std::f64::consts::PI;

fn legendre(n: usize, x: f64) -> (f64, f64) {
    // returns P_n(x), P_{n-1}(x)
    let (mut p0, mut p1) = (1.0, x);
    if n == 0 {
        return (1.0, 0.0);
    }
    for k in 2..=n {
        let k = k as f64;
        let p2 = ((2.0 * k - 1.0) * x * p1 - (k - 1.0) * p0) / k;
        p0 = p1;
        p1 = p2;
    }
    (p1, p0)
}

/// Gauss-Legendre nodes and weights on [a, b], ascending.
pub fn gauss(n: usize, a: f64, b: f64) -> (Vec<f64>, Vec<f64>) {
    let mut x = vec![0.0; n];
    let mut w = vec![0.0; n];
    for i in 0..n {
        let mut z = -(PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos();
        let mut dp = 1.0;
        for _ in 0..100 {
            let (p, pm) = legendre(n, z);
            dp = n as f64 * (z * p - pm) / (z * z - 1.0);
            let dz = p / dp;
            z -= dz;
            if dz.abs() < 1e-15 {
                break;
            }
        }
        x[i] = 0.5 * (a + b) + 0.5 * (b - a) * z;
        w[i] = (b - a) / ((1.0 - z * z) * dp * dp);
    }
    (x, w)
}

/// Gauss-Radau nodes on (a, b], where b itself is a node. Ascending.
pub fn radau(n: usize, a: f64, b: f64) -> (Vec<f64>, Vec<f64>) {
    // Radau with fixed node at -1: the other nodes are zeros of (P_{n-1}+P_n)/(1+x). Mirror to fix +1.
    let f = |z: f64| {
        let (p, pm) = legendre(n, z);
        (p + pm) / (1.0 + z)
    };
    let mut roots = vec![];
    let m = 400 * n;
    // cosine spacing resolves the clustering of roots near the ends
    let xs = |i: usize| -(PI * i as f64 / m as f64).cos();
    let mut fa = f(xs(1));
    for i in 1..m - 1 {
        let (mut lo, mut hi) = (xs(i), xs(i + 1));
        let fb = f(hi);
        if fa * fb < 0.0 {
            let mut fl = fa;
            for _ in 0..80 {
                let mid = 0.5 * (lo + hi);
                let fm = f(mid);
                if fl * fm <= 0.0 {
                    hi = mid;
                } else {
                    lo = mid;
                    fl = fm;
                }
            }
            roots.push(0.5 * (lo + hi));
        }
        fa = fb;
    }
    assert_eq!(roots.len(), n - 1);
    let nf = n as f64;
    let mut pts: Vec<(f64, f64)> = roots
        .iter()
        .map(|&z| {
            let (_, pm) = legendre(n, z);
            (-z, (1.0 - z) / (nf * nf * pm * pm))
        })
        .collect();
    pts.push((1.0, 2.0 / (nf * nf)));
    pts.sort_by(|p, q| p.0.partial_cmp(&q.0).unwrap());
    let h = 0.5 * (b - a);
    (
        pts.iter().map(|p| 0.5 * (a + b) + h * p.0).collect(),
        pts.iter().map(|p| h * p.1).collect(),
    )
}

/// P_0..P_{l_max} at x.
pub fn legendre_all(l_max: usize, x: f64, out: &mut [f64]) {
    out[0] = 1.0;
    if l_max >= 1 {
        out[1] = x;
    }
    for l in 2..=l_max {
        let lf = l as f64;
        out[l] = ((2.0 * lf - 1.0) * x * out[l - 1] - (lf - 1.0) * out[l - 2]) / lf;
    }
}
