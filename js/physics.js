import { Complex, factorial, plgndr, hypser, PI } from './math.js';
import { dipoleOpX, dipoleOpY, dipoleOpZ } from './data.js';

export class BasisState extends Complex {
    constructor(index) {
        super();
        this.index = index;
        this.n = 1; this.l = 0; this.m = 0;
        this.elevel = 0;
        this.orb = null;
    }
    getText() { return `n=${this.n}, l=${this.l}, m=${this.m}`; }
}

export class Orbital {
    constructor(bs) {
        this.state = bs;
        this.n = bs.n; this.l = bs.l; this.m = bs.m;
        this.reMult = 0; this.imMult = 0;
        this.dataR = null; this.dataTh = null;
        this.dataPhiR = null; this.dataPhiI = null;
    }

    setupFrame(mult) {
        this.reMult = this.state.re * mult;
        this.imMult = this.state.im * mult;
    }

    precompute(dataSize, resadj) {
        let dshalf = Math.floor(dataSize / 2);
        let mult = 75 / 50.0; 

        let mpos = (this.m < 0) ? -this.m : this.m;
        let lgcorrect = Math.pow(-1, this.m);
        let norm = this.radialNorm(this.n, this.l) * this.sphericalNorm(this.l, mpos);

        this.dataR = new Float32Array(dataSize);
        for (let x = 0; x < dataSize; x++) {
            let r = x * resadj + 1e-8;
            let rho = 2 * r * mult / this.n;
            let rhol = Math.pow(rho, this.l) * norm;
            this.dataR[x] = hypser(this.l + 1 - this.n, 2 * this.l + 2, rho) * rhol * Math.exp(-rho / 2);
        }

        if (this.l > 0) {
            this.dataTh = new Float32Array(dataSize + 1);
            for (let x = 0; x <= dataSize; x++) {
                let th = (x - dshalf) / dshalf;
                this.dataTh[x] = lgcorrect * plgndr(this.l, mpos, th);
            }
        }

        if (this.m != 0) {
            this.dataPhiR = new Float32Array(8 * (dataSize + 1));
            this.dataPhiI = new Float32Array(8 * (dataSize + 1));
            let ix = 0;
            for (let x = 0; x < 8; x++) {
                for (let y = 0; y <= dataSize; y++, ix++) {
                    let phi = x * PI / 4 + y * (PI / 4) / dataSize;
                    this.dataPhiR[ix] = Math.cos(phi * mpos);
                    this.dataPhiI[ix] = Math.sin(phi * mpos);
                }
            }
        }
    }

    radialNorm(n, l) {
        return Math.sqrt(4. * factorial(n + l) / (Math.pow(n, 4) * factorial(n - l - 1))) / factorial(2 * l + 1);
    }

    sphericalNorm(l, m) {
        return Math.sqrt((2 * l + 1) * factorial(l - m) / (4 * PI * factorial(l + m)));
    }
    
    computePoint(r, costh, phiIndex, out) {} 
}

export class SOrbital extends Orbital {
    computePoint(r, costh, phiIndex, out) {
        let v = this.dataR[r];
        out.r += this.reMult * v;
        out.i += this.imMult * v;
    }
}

export class MZeroOrbital extends Orbital {
    computePoint(r, costh, phiIndex, out) {
        let v = this.dataR[r] * this.dataTh[costh];
        out.r += v * this.reMult;
        out.i += v * this.imMult;
    }
}

export class PairedOrbital extends Orbital {
    constructor(bs, negstate) {
        super(bs);
        this.negstate = negstate;
        this.f1=0; this.f2=0; this.f3=0; this.f4=0;
    }

    setupFrame(mult) {
        let a = this.state.re * mult;
        let b = this.state.im * mult;
        let c = this.negstate.re * mult;
        let d = this.negstate.im * mult;
        let mphase = Math.pow(-1, this.m);
        a *= mphase; b *= mphase;
        this.f1 = a + c; this.f2 = d - b;
        this.f3 = b + d; this.f4 = a - c;
    }

    computePoint(r, costh, phiIndex, out) {
        let q = this.dataR[r] * this.dataTh[costh];
        let phiValR = this.dataPhiR[phiIndex];
        let phiValI = this.dataPhiI[phiIndex];
        out.r += q * (this.f1 * phiValR + this.f2 * phiValI);
        out.i += q * (this.f3 * phiValR + this.f4 * phiValI);
    }
}

export const Simulation = {
    states: [],
    orbitals: [],
    newcoef: [],
    stateCount: 0,
    t: 0,
    
    init() {
        let maxn = 5;
        this.stateCount = maxn*(maxn+1)*(2*maxn+1)/6;
        this.states = [];
        this.newcoef = [];
        
        let n = 1, l = 0, m = 0;
        for (let i = 0; i < this.stateCount; i++) {
            let bs = new BasisState(i);
            bs.elevel = -1/(2.*n*n);
            bs.n = n; bs.l = l; bs.m = m;
            this.states.push(bs);
            this.newcoef.push(new Complex());
            if (m < l) m++;
            else {
                l++;
                if (l < n) m = -l;
                else { n++; l = 0; m = 0; }
            }
        }
    },

    getState(n, l, m) {
        let pre_n = n - 1;
        let pre_n_add = pre_n * (pre_n + 1) * (2 * pre_n + 1) / 6;
        let pre_l_add = l * l;
        return this.states[pre_n_add + pre_l_add + l + m];
    },

    getDipoleStateNum(bs) {
        if (bs.l == 0) return bs.n - 1;
        if (bs.l == 1) return 5 + (bs.n - 2) * 3 + bs.m + 1;
        return 17 + (bs.n - 3) * 5 + bs.m + 2;
    },

    dipoleOp(a, b, arr, isY = false) {
        let sa = this.states[a];
        let sb = this.states[b];
        
        if (sa.n == sb.n) return 0;
        if (sa.l > 2 || sb.l > 2 || sa.n > 5 || sb.n > 5) return 0;
        
        let san = this.getDipoleStateNum(sa);
        let sbn = this.getDipoleStateNum(sb);
        
        // Tenta ler direto
        let v1 = arr[san * 32 + sbn];
        
        // Se for zero ou indefinido, assume que estamos lendo
        // a parte "vazia" da matriz esparsa e tentamos o inverso.
        // Nota: checamos explicitamente != 0 para evitar falsos negativos
        if (v1 !== undefined && Math.abs(v1) > 1e-9) return v1;
        
        // Simetria Hermitiana
        let v2 = arr[sbn * 32 + san];
        if (v2 !== undefined && Math.abs(v2) > 1e-9) {
            return isY ? -v2 : v2;
        }
        
        return 0;
    },

    normalize() {
        let norm = 0;
        for(let s of this.states) norm += s.magSquared();
        if(norm == 0) return;
        let mult = 1.0 / Math.sqrt(norm);
        for(let s of this.states) s.multRe(mult);
    },

    updateOrbitals(dataSize, resadj) {
        this.orbitals = [];
        let magmin = 0; 
        for(let i=0; i<this.stateCount; i++) this.states[i].orb = null;
        
        for (let i = 0; i < this.stateCount; i++) {
            let st = this.states[i];
            let relevant = false;
            // Lógica de corte para performance (mostra orbitais relevantes)
            if (st.m == 0) {
                if (st.mag >= magmin) relevant = true;
            } else if (st.m > 0) {
                if (st.mag >= magmin || this.getState(st.n, st.l, -st.m).mag >= magmin) relevant = true;
            }
            
            if (relevant) {
                let orb;
                if (st.l == 0) orb = new SOrbital(st);
                else if (st.m == 0) orb = new MZeroOrbital(st);
                else orb = new PairedOrbital(st, this.getState(st.n, st.l, -st.m));
                orb.precompute(dataSize, resadj);
                st.orb = orb;
                this.orbitals.push(orb);
            }
        }
    },

    step(params) {
        // Aumentei ligeiramente o multiplicador base para garantir que a transição ocorra
        let tadd = Math.exp(params.speed / 20.0) * (0.1 / 5);
        let strengthMul = Math.exp(params.strength / 20.0) / (9 * 45500);
        
        let freq = this.getState(params.n1, 0, 0).elevel - this.getState(params.n2, 0, 0).elevel;
        let baseEnergy = this.getState(params.n1, 0, 0).elevel - 0.01;
        
        let dipoleArr = null;
        let circular = false;
        let cwmult = 1;
        let isY = false;
        
        if (params.dir === 0) dipoleArr = dipoleOpX;
        else if (params.dir === 1) { dipoleArr = dipoleOpY; isY = true; }
        else if (params.dir === 2) dipoleArr = dipoleOpZ;
        else if (params.dir === 3) { circular = true; cwmult = -1; }
        else if (params.dir === 4) { circular = true; }
        
        let mul1 = strengthMul * Math.sin(this.t * freq) * tadd;
        let mul2 = strengthMul * Math.cos(this.t * freq) * tadd;
        
        for (let j = 0; j < this.stateCount; j++) {
            let st = this.states[j];
            if (st.n !== params.n1 && st.n !== params.n2) {
                this.newcoef[j].setRe(0);
                continue;
            }
            
            let nr = st.re;
            let ni = st.im;
            
            for (let k = 0; k < this.stateCount; k++) {
                let sk = this.states[k];
                if (sk.n !== params.n1 && sk.n !== params.n2) continue;
                
                let termR = 0, termI = 0;
                
                if (circular) {
                    let dpx = this.dipoleOp(j, k, dipoleOpX, false);
                    let dpy = -cwmult * this.dipoleOp(j, k, dipoleOpY, true);
                    termR = mul2 * dpx;
                    termI = mul1 * dpy;
                } else {
                    let dp = mul1 * this.dipoleOp(j, k, dipoleArr, isY);
                    if (isY) { termR = 0; termI = -dp; }
                    else { termR = dp; termI = 0; }
                }
                
                // Multiplicação por i (rotação de fase da eq. Schrödinger)
                let temp = termR; termR = -termI; termI = temp;
                
                nr += termR * sk.re - termI * sk.im;
                ni += termR * sk.im + termI * sk.re;
            }
            
            let ang = -(st.elevel - baseEnergy) * tadd;
            let angr = Math.cos(ang);
            let angi = Math.sin(ang);
            
            this.newcoef[j].re = nr * angr - ni * angi;
            this.newcoef[j].im = nr * angi + ni * angr;
            this.newcoef[j].setMP();
        }
        
        for(let j=0; j<this.stateCount; j++) this.states[j].set(this.newcoef[j]);
        this.t += tadd;
        this.normalize();
    }
};
