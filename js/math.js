export const PI = Math.PI;
export const PI2 = Math.PI * 2;

export class Complex {
    constructor(re = 0, im = 0) {
        this.re = re;
        this.im = im;
        this.mag = 0;
        this.phase = 0;
        this.setMP();
    }
    set(c) { this.re = c.re; this.im = c.im; this.mag = c.mag; this.phase = c.phase; }
    setReIm(r, i) { this.re = r; this.im = i; this.setMP(); }
    setRe(r) { this.re = r; this.im = 0; this.setMP(); }
    addQuick(r, i) { this.re += r; this.im += i; }
    multReIm(r, i) { this.setReIm(this.re * r - this.im * i, this.re * i + this.im * r); }
    mult(c) { this.multReIm(c.re, c.im); }
    
    // O método que estava faltando antes
    multRe(c) {
        this.re *= c;
        this.im *= c;
        this.setMP();
    }

    setMP() {
        this.mag = Math.sqrt(this.re * this.re + this.im * this.im);
        this.phase = Math.atan2(this.im, this.re);
    }
    magSquared() { return this.mag * this.mag; }
}

export function factorial(f) {
    let res = 1;
    while (f > 1) res *= f--;
    return res;
}

export function plgndr(l, m, x) {
    // Polinômios de Legendre associados
    let fact, pll = 0, pmm, pmmp1, somx2;
    let i, ll;
    if (m < 0 || m > l || Math.abs(x) > 1.0) return 0;
    pmm = 1.0;
    if (m > 0) {
        somx2 = Math.sqrt((1.0 - x) * (1.0 + x));
        fact = 1.0;
        for (i = 1; i <= m; i++) {
            pmm *= -fact * somx2;
            fact += 2.0;
        }
    }
    if (l == m) return pmm;
    else {
        pmmp1 = x * (2 * m + 1) * pmm;
        if (l == (m + 1)) return pmmp1;
        else {
            for (ll = (m + 2); ll <= l; ll++) {
                pll = (x * (2 * ll - 1) * pmmp1 - (ll + m - 1) * pmm) / (ll - m);
                pmm = pmmp1;
                pmmp1 = pll;
            }
            return pll;
        }
    }
}

export function hypser(a, c, z) {
    // Função Hipergeométrica Confluente
    let n;
    let fac = 1;
    let result = 1;
    for (n = 1; n <= 1000; n++) {
        fac *= a * z / (n * c);
        if (fac == 0) return result;
        result += fac;
        a++;
        c++;
    }
    return 0;
}
