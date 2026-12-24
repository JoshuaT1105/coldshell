//! Minimal complex arithmetic, so the core has no dependencies.
use std::ops::{Add, Div, Mul, Neg, Sub};

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct C {
    pub re: f64,
    pub im: f64,
}
pub const fn c(re: f64, im: f64) -> C {
    C { re, im }
}
impl C {
    #[inline]
    pub fn norm_sqr(self) -> f64 {
        self.re * self.re + self.im * self.im
    }
    #[inline]
    pub fn abs(self) -> f64 {
        self.re.hypot(self.im)
    }
    #[inline]
    pub fn conj(self) -> C {
        c(self.re, -self.im)
    }
    #[inline]
    pub fn scale(self, s: f64) -> C {
        c(self.re * s, self.im * s)
    }
    /// Principal square root.
    pub fn sqrt(self) -> C {
        let r = self.abs();
        let re = ((r + self.re) * 0.5).max(0.0).sqrt();
        let im = ((r - self.re) * 0.5).max(0.0).sqrt();
        c(re, if self.im < 0.0 { -im } else { im })
    }
}
impl Add for C {
    type Output = C;
    #[inline]
    fn add(self, o: C) -> C {
        c(self.re + o.re, self.im + o.im)
    }
}
impl Sub for C {
    type Output = C;
    #[inline]
    fn sub(self, o: C) -> C {
        c(self.re - o.re, self.im - o.im)
    }
}
impl Mul for C {
    type Output = C;
    #[inline]
    fn mul(self, o: C) -> C {
        c(self.re * o.re - self.im * o.im, self.re * o.im + self.im * o.re)
    }
}
impl Div for C {
    type Output = C;
    #[inline]
    fn div(self, o: C) -> C {
        let d = 1.0 / o.norm_sqr();
        c((self.re * o.re + self.im * o.im) * d, (self.im * o.re - self.re * o.im) * d)
    }
}
impl Neg for C {
    type Output = C;
    #[inline]
    fn neg(self) -> C {
        c(-self.re, -self.im)
    }
}
