import { PI, PI2 } from './math.js';

export class Renderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 0;
        this.height = 0;
        
        // Raymarching params
        this.rotMatrix = [1,0,0, 0,1,0, 0,0,1];
        this.viewDistance = 12;
        this.zoom = 12;
        this.sampleCount = 15;
        this.sampleMult = new Int32Array(this.sampleCount);
        this.initSampleMult();
        
        // Colors
        this.phaseColors = [];
        this.initPhaseColors();
        
        // Internal buffer
        this.gridSizeX = 100;
        this.gridSizeY = 100;
        this.dataSize = 0;
        this.resadj = 0;
        this.pixels = null;
        this.imageData = null;
    }

    setResolution(val) {
        this.gridSizeX = this.gridSizeY = val;
        this.canvas.width = val;
        this.canvas.height = val;
        this.dataSize = val * 4;
        this.resadj = 50. / this.dataSize;
        
        this.pixels = new Uint8ClampedArray(val * val * 4);
        this.imageData = new ImageData(this.pixels, val, val);
        return { dataSize: this.dataSize, resadj: this.resadj };
    }

    initSampleMult() {
        for (let i = 1; i < this.sampleCount; i += 2) {
            this.sampleMult[i] = 4;
            this.sampleMult[i+1] = 2;
        }
        this.sampleMult[0] = this.sampleMult[this.sampleCount-1] = 1;
    }

    initPhaseColors() {
        const count = 50;
        for (let i = 0; i < 8; i++) {
            for (let j = 0; j < count; j++) {
                let ang = Math.atan(j / count) + i * PI / 4;
                ang *= 3 / PI;
                let hsec = Math.floor(ang);
                let a2 = ang % 1;
                let a3 = 1. - a2;
                let r=0, g=0, b=0;
                switch(hsec) {
                    case 6: case 0: r=1; g=a2; b=0; break;
                    case 1: r=a3; g=1; b=0; break;
                    case 2: r=0; g=1; b=a2; break;
                    case 3: r=0; g=a3; b=1; break;
                    case 4: r=a2; g=0; b=1; break;
                    case 5: r=1; g=0; b=a3; break;
                }
                this.phaseColors.push({r, g, b});
            }
        }
    }

    rotate(dx, dy) {
        // Rotação simplificada
        let ang1 = dx / 100.0;
        let ang2 = -dy / 100.0;
        let c1 = Math.cos(ang1), s1 = Math.sin(ang1);
        let c2 = Math.cos(ang2), s2 = Math.sin(ang2);
        
        let rotm2 = [c1, -s1*s2, c2*s1, 0, c2, s2, -s1, -c1*s2, c1*c2];
        let res = new Float32Array(9);
        
        for(let j=0; j<3; j++)
            for(let i=0; i<3; i++) {
                let v = 0;
                for(let k=0; k<3; k++) v += this.rotMatrix[k+j*3] * rotm2[i+k*3];
                res[i+j*3] = v;
            }
        this.rotMatrix = res;
    }

    // Funções auxiliares de renderização
    getPhaseColor(x, y) {
        const count = 50;
        let val = 0, offset = 0;
        if (x==0 && y==0) return this.phaseColors[0];
        
        if (y >= 0) {
            if (x >= 0) { if (x >= y) { offset=0; val=y/x; } else { offset=count; val=1-x/y; } }
            else { if (-x <= y) { offset=2*count; val=-x/y; } else { offset=3*count; val=1+y/x; } }
        } else {
            if (x <= 0) { if (y >= x) { offset=4*count; val=y/x; } else { offset=5*count; val=1-x/y; } }
            else { if (-y >= x) { offset=6*count; val=-x/y; } else { offset=7*count; val=1+y/x; } }
        }
        let idx = offset + Math.floor(val * (count - 1));
        return this.phaseColors[idx] || this.phaseColors[0];
    }

    calcPhiIndex(x, y) {
        let phiSector = 0, val = 0;
        if (x==0 && y==0) return 0;
        if (y >= 0) {
            if (x >= 0) { if (x >= y) { phiSector=0; val=y/x; } else { phiSector=1; val=1-x/y; } }
            else { if (-x <= y) { phiSector=2; val=-x/y; } else { phiSector=3; val=1+y/x; } }
        } else {
            if (x <= 0) { if (y >= x) { phiSector=4; val=y/x; } else { phiSector=5; val=1-x/y; } }
            else { if (-y >= x) { phiSector=6; val=-x/y; } else { phiSector=7; val=1+y/x; } }
        }
        return (phiSector * (this.dataSize + 1)) + Math.floor(val * this.dataSize);
    }

    render(orbitals, states, options) {
        // Limpa
        this.ctx.fillStyle = "black";
        this.ctx.fillRect(0,0, this.canvas.width, this.canvas.height);

        // Renderização de Volume (Raymarch)
        this.renderVolume(orbitals, states, options);
        
        if(options.showAxes) this.drawAxes();
        if(options.showPot) this.drawPotential(states);
    }

    renderVolume(orbitals, states, options) {
        let w = this.gridSizeX, h = this.gridSizeY;
        let norm = 0;
        for(let s of states) norm += s.magSquared();
        let normmult = (norm === 0) ? 0 : Math.sqrt(1/norm);

        for (let o of orbitals) o.setupFrame(normmult);

        let izoom = 1/this.zoom;
        let xmult = this.dataSize/2.0, ymult = this.dataSize/2.0, zmult = this.dataSize/2.0;
        
        let pIdx = 0;
        let dshalf = this.dataSize/2;
        let cVal = {r:0, i:0};
        
        // Raymarching Loop
        for (let j = 0; j < h; j++) {
            for (let i = 0; i < w; i++) {
                let camvx0 = (2 * i / w - 1) * izoom;
                let camvy0 = -(2 * j / h - 1) * izoom;
                
                let camx = this.rotMatrix[2] * this.viewDistance;
                let camy = this.rotMatrix[5] * this.viewDistance;
                let camz = this.rotMatrix[8] * this.viewDistance;
                let camvx = this.rotMatrix[0]*camvx0 + this.rotMatrix[1]*camvy0 - this.rotMatrix[2];
                let camvy = this.rotMatrix[3]*camvx0 + this.rotMatrix[4]*camvy0 - this.rotMatrix[5];
                let camvz = this.rotMatrix[6]*camvx0 + this.rotMatrix[7]*camvy0 - this.rotMatrix[8];
                let camnorm = Math.sqrt(camvx0*camvx0 + camvy0*camvy0 + 1);

                let boundRadius2 = 32*32;
                let a = camvx*camvx + camvy*camvy + camvz*camvz;
                let b = 2*(camvx*camx + camvy*camy + camvz*camz);
                let c = camx*camx + camy*camy + camz*camz - boundRadius2;
                let discrim = b*b - 4*a*c;

                let r=0, g=0, bl=0;

                if (discrim >= 0) {
                    discrim = Math.sqrt(discrim);
                    let mint = (-b - discrim) / (2*a);
                    let maxt = (-b + discrim) / (2*a);
                    let tstep = (maxt - mint) / (this.sampleCount - 1);
                    let pathlen = (maxt - mint) * camnorm;
                    
                    let xx = (camx + camvx * mint) * xmult;
                    let yy = (camy + camvy * mint) * ymult;
                    let zz = (camz + camvz * mint) * zmult;
                    camvx *= tstep*xmult; camvy *= tstep*ymult; camvz *= tstep*zmult;

                    let simpr=0, simpg=0, simpb=0;
                    for (let n = 0; n < this.sampleCount; n++) {
                        let rad = Math.sqrt(xx*xx + yy*yy + zz*zz);
                        let ri = Math.floor(rad);
                        
                        if (ri < this.dataSize) {
                            let costh = zz/rad;
                            let costhi = Math.floor(costh * dshalf + dshalf);
                            if (costhi < 0) costhi=0; if (costhi > this.dataSize) costhi=this.dataSize;
                            
                            let phiIndex = this.calcPhiIndex(xx, yy);
                            cVal.r = 0; cVal.i = 0;
                            for (let orb of orbitals) orb.computePoint(ri, costhi, phiIndex, cVal);
                            
                            let fv = cVal.r*cVal.r + cVal.i*cVal.i;
                            fv *= this.sampleMult[n];
                            
                            if (options.useColor) {
                                let col = this.getPhaseColor(cVal.r, cVal.i);
                                simpr += col.r * fv; simpg += col.g * fv; simpb += col.b * fv;
                            } else {
                                simpr += fv;
                            }
                        }
                        xx += camvx; yy += camvy; zz += camvz;
                    }
                    if (!options.useColor) simpg = simpb = simpr;
                    let factor = options.brightness * pathlen / this.sampleCount;
                    r = Math.floor(simpr * factor);
                    g = Math.floor(simpg * factor);
                    bl = Math.floor(simpb * factor);
                }
                this.pixels[pIdx++] = r > 255 ? 255 : r;
                this.pixels[pIdx++] = g > 255 ? 255 : g;
                this.pixels[pIdx++] = bl > 255 ? 255 : bl;
                this.pixels[pIdx++] = 255;
            }
        }
        this.ctx.putImageData(this.imageData, 0, 0);
    }

    drawAxes() {
        // Eixos no canto inferior direito
        const axisSize = this.canvas.width * 0.15;
        const padding = this.canvas.width * 0.1;
        const originX = this.canvas.width - padding;
        const originY = this.canvas.height - padding;

        const project = (x, y, z) => {
            let rx = x*this.rotMatrix[0] + y*this.rotMatrix[3] + z*this.rotMatrix[6];
            let ry = x*this.rotMatrix[1] + y*this.rotMatrix[4] + z*this.rotMatrix[7];
            return { x: originX + rx * axisSize, y: originY - ry * axisSize };
        };

        this.ctx.lineWidth = 1;
        let fontSize = Math.max(8, Math.floor(this.canvas.width / 25));
        this.ctx.font = `bold ${fontSize}px sans-serif`;

        // X
        let px = project(1, 0, 0);
        this.ctx.strokeStyle = 'red'; this.ctx.beginPath(); this.ctx.moveTo(originX, originY); this.ctx.lineTo(px.x, px.y); this.ctx.stroke();
        this.ctx.fillStyle = 'red'; this.ctx.fillText("x", px.x, px.y);
        // Y
        let py = project(0, 1, 0);
        this.ctx.strokeStyle = 'lime'; this.ctx.beginPath(); this.ctx.moveTo(originX, originY); this.ctx.lineTo(py.x, py.y); this.ctx.stroke();
        this.ctx.fillStyle = 'lime'; this.ctx.fillText("y", py.x, py.y);
        // Z
        let pz = project(0, 0, 1);
        this.ctx.strokeStyle = 'cyan'; this.ctx.beginPath(); this.ctx.moveTo(originX, originY); this.ctx.lineTo(pz.x, pz.y); this.ctx.stroke();
        this.ctx.fillStyle = 'cyan'; this.ctx.fillText("z", pz.x, pz.y);
    }

    drawPotential(states) {
        let fontSize = Math.max(8, Math.floor(this.canvas.width / 30));
        this.ctx.font = `${fontSize}px monospace`;
        let lineHeight = fontSize + 2;
        let boxWidth = this.canvas.width * 0.4;
        
        this.ctx.fillStyle = "rgba(0,0,0,0.3)";
        this.ctx.fillRect(0, 0, boxWidth, lineHeight * 8);

        this.ctx.fillStyle = "#fff";
        let x = 4;
        let y = lineHeight;
        this.ctx.fillText("Energia:", x, y);
        
        for(let st of states) {
            if (st.magSquared() > 0.01) {
                y += lineHeight;
                this.ctx.fillStyle = (st.magSquared() > 0.9) ? "yellow" : "#aaa";
                this.ctx.fillText(st.getText() + " E=" + st.elevel.toFixed(3), x, y);
            }
        }
    }
}
