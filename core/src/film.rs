//! Whole-film solve: every wavelength from ultraviolet to far infrared, plus the heat balance.
use crate::complex::{c, C};
use crate::optics::{bulk, packing, Angles, Bulk, Filler, Voids};
use crate::rt::{slab, Slab, NQ, N_CHI};

pub const NS: usize = 145;
pub const NT: usize = 111;
pub const NW: usize = NS + NT;
pub const NPW: usize = 11;
pub const ND: usize = NQ / 2; // directions that connect to the sky

/// Order of the materials in model.bin.
pub const MATERIALS: [&str; 10] = [
    "acrylic", "calcite_o", "calcite_e", "barite", "rutile_o", "rutile_e", "silica", "glass", "hematite_o", "hematite_e",
];
/// Selectable fillers: list of (material, weight). Uniaxial crystals average 2/3 ordinary + 1/3 extraordinary.
pub const FILLERS: [&[(usize, f64)]; 5] = [
    &[(1, 2.0 / 3.0), (2, 1.0 / 3.0)], // calcite: eggshell, shell, limestone
    &[(3, 1.0)],                       // barite
    &[(4, 2.0 / 3.0), (5, 1.0 / 3.0)], // rutile titanium dioxide
    &[(7, 1.0)],                       // waste glass
    &[(8, 2.0 / 3.0), (9, 1.0 / 3.0)], // iron oxide red
];

pub struct Model {
    pub lam: Vec<f64>,
    pub sun: Vec<f64>,
    pub wt: Vec<f64>,
    pub xyz: Vec<f64>,
    pub pw: Vec<f64>,
    pub sky_zen: Vec<f64>,
    pub sky_b: Vec<f64>,
    pub sky_far: Vec<f64>,
    pub nk: Vec<Vec<C>>,
    pub ang: Angles,
}
impl Model {
    /// `d` is model.bin: see tools/build_model.py for the layout.
    pub fn new(d: &[f64]) -> Model {
        let mut p = 0;
        let mut take = |n: usize| {
            p += n;
            d[p - n..p].to_vec()
        };
        let solar = take(NS);
        let sun = take(NS);
        let th = take(NT);
        let wt = take(NT);
        let xyz = take(3 * NS);
        let pw = take(NPW);
        let sky_zen = take(NPW * NT);
        let sky_b = take(NPW * NT);
        let sky_far = take(NPW);
        take(NPW * NT); // hemispheric table, used only by tests
        let nk = MATERIALS
            .iter()
            .map(|_| {
                let n = take(NW);
                let k = take(NW);
                n.iter().zip(&k).map(|(a, b)| c(*a, *b)).collect()
            })
            .collect();
        Model { lam: [solar, th].concat(), sun, wt, xyz, pw, sky_zen, sky_b, sky_far, nk, ang: Angles::new() }
    }
}

#[derive(Clone, Debug)]
pub struct Recipe {
    /// (filler id, share of solids by volume, d50 um, geometric std)
    pub fillers: Vec<(usize, f64, f64, f64)>,
    pub air: f64,
    pub thickness_um: f64,
    /// substrate diffuse reflectance in the solar range
    pub substrate: f64,
    /// extra imaginary index of filler 0 (shell organics), at 0.4 um, fading into the near infrared
    pub impurity_k: f64,
    pub voids: Voids,
    /// 1 = perfectly dispersed hard spheres, 0 = no positional order (strong clustering)
    pub order: f64,
}

pub struct Film {
    /// per wavelength: directional reflectance at ND angles (last is normal incidence)
    pub r: Vec<[f64; ND]>,
    pub sub: Vec<[f64; ND]>,
    pub mu: Vec<[f64; ND]>,
    pub w: Vec<[f64; ND]>,
    pub bulk: Vec<Bulk>,
}

pub fn bulk_at(m: &Model, rc: &Recipe, i: usize) -> Bulk {
    let lam = m.lam[i];
    let pvc: f64 = rc.fillers.iter().map(|f| f.1).sum();
    let fl: Vec<Filler> = rc.fillers.iter().map(|f| Filler { share: f.1, d50_um: f.2, sigma: f.3 }).collect();
    let nk: Vec<Vec<(C, f64)>> = rc
        .fillers
        .iter()
        .map(|f| {
            FILLERS[f.0]
                .iter()
                .map(|&(id, w)| {
                    let mut n = m.nk[id][i];
                    if f.0 == 0 && lam < 2.6 {
                        n.im += rc.impurity_k * (-(lam - 0.4) / 0.25).exp().min(3.0);
                    }
                    (n, w)
                })
                .collect()
        })
        .collect();
    bulk(lam, &fl, &nk, m.nk[0][i], packing(pvc, rc.air), &m.ang, N_CHI, rc.voids, rc.order)
}

pub fn solve(m: &Model, rc: &Recipe, idx: impl Iterator<Item = usize>) -> Film {
    let mut f = Film { r: vec![], sub: vec![], mu: vec![], w: vec![], bulk: vec![] };
    for i in idx {
        let b = bulk_at(m, rc, i);
        // roofing materials (membrane, concrete, painted metal) emit about 0.9 in the infrared
        let rho = if i < NS { rc.substrate } else { 0.1 };
        let s: Slab = slab(&b, rc.thickness_um, rho);
        let a = |v: &Vec<f64>| -> [f64; ND] { v.as_slice().try_into().unwrap() };
        f.r.push(a(&s.r));
        f.sub.push(a(&s.sub));
        f.mu.push(a(&s.mu_ext));
        f.w.push(a(&s.w_hemi));
        f.bulk.push(b);
    }
    f
}

/// Solar reflectance as published papers report it: normal incidence, AM1.5 global, up to 2.5 um.
pub fn solar_mean_paper(m: &Model, v: &[[f64; ND]]) -> f64 {
    let it = || (0..NS).filter(|&i| m.lam[i] <= 2.5);
    it().map(|i| m.sun[i] * v[i][ND - 1]).sum::<f64>() / it().map(|i| m.sun[i]).sum::<f64>()
}
/// Solar-weighted average of the normal-incidence value (AM1.5 global, 0.28-4 um).
pub fn solar_mean(m: &Model, v: &[[f64; ND]]) -> f64 {
    let s: f64 = m.sun.iter().sum();
    m.sun.iter().zip(v).map(|(w, r)| w * r[ND - 1]).sum::<f64>() / s
}
pub fn solar_mean_hemi(m: &Model, f: &Film) -> f64 {
    let s: f64 = m.sun.iter().sum();
    (0..NS).map(|i| m.sun[i] * (0..ND).map(|j| f.r[i][j] * f.w[i][j]).sum::<f64>()).sum::<f64>() / s
}

/// Every `step`-th wavelength solved, the rest interpolated: used by the optimiser and by live dragging.
pub fn solve_coarse(m: &Model, rc: &Recipe, step: usize) -> Film {
    let mut idx: Vec<usize> = (0..NS).step_by(step).collect();
    if *idx.last().unwrap() != NS - 1 {
        idx.push(NS - 1);
    }
    let a = idx.len();
    idx.extend((NS..NW).step_by(step));
    if *idx.last().unwrap() != NW - 1 {
        idx.push(NW - 1);
    }
    let c = solve(m, rc, idx.iter().copied());
    let mut f = Film { r: vec![], sub: vec![], mu: vec![], w: vec![], bulk: vec![] };
    let mut k = 0;
    for i in 0..NW {
        while k + 1 < idx.len() - 1 && idx[k + 1] <= i || (k + 1 == a && i >= NS) {
            k += 1;
        }
        let t = ((m.lam[i] - m.lam[idx[k]]) / (m.lam[idx[k + 1]] - m.lam[idx[k]])).clamp(0.0, 1.0);
        let mix = |v: &Vec<[f64; ND]>| std::array::from_fn(|j| v[k][j] + t * (v[k + 1][j] - v[k][j]));
        f.r.push(mix(&c.r));
        f.sub.push(mix(&c.sub));
        f.mu.push(mix(&c.mu));
        f.w.push(mix(&c.w));
    }
    f
}

/// Mean emissivity in the 8-13 um sky window at normal incidence, weighted by a 300 K black body.
pub fn window_emissivity(m: &Model, f: &Film) -> f64 {
    let (mut a, mut b) = (0.0, 0.0);
    for i in NS..NW {
        if (8.0..=13.0).contains(&m.lam[i]) {
            let w = m.wt[i - NS] * crate::heat::planck(m.lam[i], 300.0);
            a += w * (1.0 - f.r[i][ND - 1]);
            b += w;
        }
    }
    a / b
}
