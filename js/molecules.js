/**
 * molecules.js
 * 微觀分子碰撞與鎖鑰模型引擎（HTML5 Canvas）
 * - 每一個紫色方形澱粉必須實際進入正常酶的方形活性部位並完成分解，絕不憑空瞬間轉換
 * - 不同温度下分子動能速率差異鮮明，並以物理子步防止高速穿牆或重疊
 * - 所有粒子之間具備彈性碰撞與防重疊分離計算
 */
window.EnzymeLab = window.EnzymeLab || {};

window.EnzymeLab.MoleculeSim = (function () {
    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    class MoleculeSim {
        constructor(canvas) {
            this.canvas = canvas;
            this.ctx = canvas.getContext("2d");
            this.width = 600;
            this.height = 290;

            this.enzymes = [];
            this.substrates = [];
            this.products = [];
            this.effects = [];

            this.totalSubstrates = 12;
            this.temp = 20;
            this.kineticSpeed = 0.26;
            this.isRunning = false;
            this.isPaused = false;
            this.speedMultiplier = 1;

            this.resize();
            window.addEventListener("resize", () => this.resize());
            this.initIdleScene();
        }

        resize() {
            const rect = this.canvas.parentElement.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            this.width = Math.max(320, rect.width);
            this.height = Math.max(240, rect.height);
            this.canvas.width = this.width * dpr;
            this.canvas.height = this.height * dpr;
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        initIdleScene() {
            this.setupExperiment(20, 0, false);
            this.isRunning = false;
            this.render();
        }

        /**
         * 尋找不與現有粒子重疊的初始位置
         */
        findFreePosition(radius, existingList) {
            const margin = radius + 10;
            for (let attempt = 0; attempt < 50; attempt++) {
                const x = margin + Math.random() * (this.width - margin * 2);
                const y = margin + Math.random() * (this.height - margin * 2);
                let overlap = false;
                for (const other of existingList) {
                    const minD = radius + other.radius + 5;
                    if (Math.hypot(x - other.x, y - other.y) < minD) {
                        overlap = true;
                        break;
                    }
                }
                if (!overlap) return { x, y };
            }
            return {
                x: margin + Math.random() * (this.width - margin * 2),
                y: margin + Math.random() * (this.height - margin * 2)
            };
        }

        /**
         * 初始化新實驗分子群
         */
        setupExperiment(temp, denaturedRatio, keepExistingEnzymes = false) {
            this.temp = temp;
            this.kineticSpeed = window.EnzymeLab.Model.getKineticSpeed(temp);
            this.effects = [];

            const totalEnzymes = 10;
            const denaturedCount = Math.round(totalEnzymes * denaturedRatio);

            if (!keepExistingEnzymes || this.enzymes.length === 0) {
                this.enzymes = [];
                for (let i = 0; i < totalEnzymes; i++) {
                    const radius = 22;
                    const pos = this.findFreePosition(radius, this.enzymes);
                    const angle = Math.random() * Math.PI * 2;
                    this.enzymes.push({
                        type: "enzyme",
                        x: pos.x,
                        y: pos.y,
                        vx: Math.cos(angle),
                        vy: Math.sin(angle),
                        rot: Math.random() * Math.PI * 2,
                        vrot: (Math.random() < 0.5 ? -1 : 1) * (0.008 + Math.random() * 0.014),
                        radius,
                        mass: 5.0,
                        denatured: i < denaturedCount,
                        boundSubstrate: null,
                        bindTimerSim: 0,
                        bindDurationSim: 0.24,
                        cooldownSim: 0
                    });
                }
            } else {
                // 移回 40°C 驗證：保留原有酶分子與其是否已變性的狀態
                this.enzymes.forEach((e) => {
                    e.boundSubstrate = null;
                    e.bindTimerSim = 0;
                    e.cooldownSim = 0;
                });
            }

            // 重置方形澱粉受質與圓形麥芽糖生成物
            this.substrates = [];
            this.products = [];
            const occupied = [...this.enzymes];

            for (let i = 0; i < this.totalSubstrates; i++) {
                const radius = 10.5;
                const pos = this.findFreePosition(radius, occupied);
                const angle = Math.random() * Math.PI * 2;
                const sub = {
                    type: "substrate",
                    x: pos.x,
                    y: pos.y,
                    vx: Math.cos(angle),
                    vy: Math.sin(angle),
                    rot: Math.random() * Math.PI * 2,
                    vrot: (Math.random() - 0.5) * 0.028,
                    radius,
                    size: 15,
                    mass: 1.6
                };
                this.substrates.push(sub);
                occupied.push(sub);
            }
        }

        getEnzymeCounts() {
            const total = this.enzymes.length;
            const denatured = this.enzymes.filter((e) => e.denatured).length;
            return { active: total - denatured, denatured, total };
        }

        /**
         * 是否仍有任何未完成催化分解的澱粉（自由或正在結合中）
         */
        hasRemainingStarch() {
            if (this.substrates.length > 0) return true;
            return this.enzymes.some((e) => e.boundSubstrate !== null);
        }

        /**
         * 正常酶完成催化後，從方形活性部位開口釋放出兩個圓形麥芽糖
         */
        releaseProductsFromEnzyme(e) {
            e.boundSubstrate = null;
            e.bindTimerSim = 0;
            e.cooldownSim = 0.08;

            const cos = Math.cos(e.rot);
            const sin = Math.sin(e.rot);
            const offsetDist = e.radius + 9;
            const p1x = e.x + cos * offsetDist - sin * 6;
            const p1y = e.y + sin * offsetDist + cos * 6;
            const p2x = e.x + cos * offsetDist + sin * 6;
            const p2y = e.y + sin * offsetDist - cos * 6;

            this.addProduct(p1x, p1y, e.rot + 0.38);
            this.addProduct(p2x, p2y, e.rot - 0.38);

            this.effects.push({
                x: e.x + cos * 14,
                y: e.y + sin * 14,
                alpha: 1.0,
                text: "生成物釋放",
                color: "#fbbf24"
            });
        }

        addProduct(x, y, angle) {
            const r = 6;
            this.products.push({
                type: "product",
                x: Math.max(r + 4, Math.min(this.width - r - 4, x)),
                y: Math.max(r + 4, Math.min(this.height - r - 4, y)),
                vx: Math.cos(angle) * 1.15,
                vy: Math.sin(angle) * 1.15,
                radius: r,
                mass: 0.9
            });
        }

        /**
         * 更新粒子運動、彈性碰撞與鎖鑰結合分解
         * @param {number} dtSec 畫面幀間隔（秒）
         * @param {number} simDeltaMin 本幀推進的模擬時間（分鐘）
         * @param {boolean} canCatalyze 目前是否處於可催化反應階段
         * @param {number} simMinutes 目前累積模擬時間（分鐘）
         * @param {number|null} disappearTime 預期澱粉消失時間（分鐘）
         */
        update(dtSec, simDeltaMin = 0, canCatalyze = false, simMinutes = 0, disappearTime = null) {
            if (this.isPaused) return;

            // 速度隨温度真實放大；多倍速時以子步計算避免粒子穿牆或重疊
            const speedScale = Math.min(3.5, Math.max(0.5, this.speedMultiplier));
            const totalStep = dtSec * 60 * this.kineticSpeed * speedScale;
            const subSteps = Math.max(1, Math.min(12, Math.ceil(totalStep / 1.4)));
            const step = totalStep / subSteps;
            const thermalJitter = this.temp >= 60 ? ((this.temp - 55) / 45) * 0.45 : 0;

            // 以模擬時間計算結合持續時間；若接近終點自動縮短剩餘時間，確保在 disappearTime 前釋放完畢
            const baseBindDurSim =
                disappearTime !== null ? Math.min(0.22, disappearTime * 0.16) : 0.22;
            const remainingSim =
                disappearTime !== null ? Math.max(0.03, disappearTime - simMinutes) : baseBindDurSim;
            const bindDurSim = Math.min(baseBindDurSim, remainingSim * 0.85);

            // 1. 更新結合計時與冷卻（嚴格以模擬時間同步）
            for (const e of this.enzymes) {
                if (e.cooldownSim > 0) {
                    e.cooldownSim = Math.max(0, e.cooldownSim - simDeltaMin);
                }
                if (e.boundSubstrate) {
                    e.bindDurationSim = Math.min(e.bindDurationSim || baseBindDurSim, bindDurSim);
                    e.bindTimerSim += simDeltaMin > 0 ? simDeltaMin : dtSec * 0.22 * this.speedMultiplier;
                    if (e.bindTimerSim >= e.bindDurationSim) {
                        this.releaseProductsFromEnzyme(e);
                    }
                }
            }

            // 2. 計算進度：放行自然有效碰撞，僅在落後進度或接近終點時引導受質繞向開口（不轉動酶）
            let allowNewBinding = false;
            let backlog = 0;
            let progress = 0;
            let guideStrength = 0;

            if (this.isRunning && canCatalyze && disappearTime !== null && this.temp > 5) {
                const bindDeadline = Math.max(0.3, disappearTime - baseBindDurSim * 1.2);
                progress = Math.min(1, simMinutes / bindDeadline);
                const targetFree = Math.max(0, Math.round(this.totalSubstrates * (1 - progress)));
                backlog = this.substrates.length - targetFree;

                // 容許自然隨機碰撞提前最多 2 顆，避免正面撞上卻被硬擋開
                allowNewBinding =
                    this.substrates.length > Math.max(0, targetFree - 2) || progress >= 0.78;

                if (backlog > 0 || progress >= 0.72) {
                    const urgency = Math.max(0, (progress - 0.55) / 0.45);
                    guideStrength = Math.min(1.0, Math.max(0, backlog) * 0.14 + urgency * 0.85);
                }
            }

            // 3. 執行物理子步（位移、純隨機／繞行對接結合、彈性防重疊）
            for (let sIdx = 0; sIdx < subSteps; sIdx++) {
                const dockingPairs = new Set();
                const guidedSubs = new Set();

                if (allowNewBinding && this.substrates.length > 0) {
                    // (a) 正面對接保護：受質已接近開口正面時，避免被邊緣提早彈飛
                    for (const e of this.enzymes) {
                        if (e.denatured || e.boundSubstrate || e.cooldownSim > 0) continue;
                        for (const s of this.substrates) {
                            const dx = s.x - e.x;
                            const dy = s.y - e.y;
                            const d = Math.hypot(dx, dy);
                            if (d < e.radius + s.radius + 10) {
                                const angleToSub = Math.atan2(dy, dx);
                                if (Math.abs(normalizeAngle(angleToSub - e.rot)) < 0.85) {
                                    dockingPairs.add(e);
                                    dockingPairs.add(s);
                                }
                            }
                        }
                    }

                    // (b) 進度落後或逼近終點時：完全不轉動酶，只引導受質平順繞到開口正面
                    if (guideStrength > 0) {
                        const usedEnzymes = new Set();
                        let guidedCount = 0;
                        const maxGuided =
                            progress >= 0.82 ? this.substrates.length : Math.max(1, backlog);

                        for (const s of this.substrates) {
                            if (guidedCount >= maxGuided) break;

                            let bestEnzyme = null;
                            let bestScore = Infinity;

                            for (const e of this.enzymes) {
                                if (e.denatured || e.boundSubstrate || e.cooldownSim > 0 || usedEnzymes.has(e)) {
                                    continue;
                                }
                                const dx = s.x - e.x;
                                const dy = s.y - e.y;
                                const d = Math.hypot(dx, dy);
                                const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - e.rot));

                                // 優先挑選開口本來就面向受質的酶
                                const score = d + angleDiff * 140;
                                if (score < bestScore) {
                                    bestScore = score;
                                    bestEnzyme = e;
                                }
                            }

                            if (bestEnzyme) {
                                usedEnzymes.add(bestEnzyme);
                                guidedSubs.add(s);
                                guidedCount++;

                                const relAngle = normalizeAngle(
                                    Math.atan2(s.y - bestEnzyme.y, s.x - bestEnzyme.x) - bestEnzyme.rot
                                );

                                let targetX;
                                let targetY;
                                if (Math.abs(relAngle) < 1.15) {
                                    // 已在開口前側：直接對準活性部位開口
                                    targetX = bestEnzyme.x + Math.cos(bestEnzyme.rot) * (bestEnzyme.radius + 3);
                                    targetY = bestEnzyme.y + Math.sin(bestEnzyme.rot) * (bestEnzyme.radius + 3);
                                } else {
                                    // 在酶的側面或後方：先繞行至側面中繼點，避免直接撞背彈開
                                    const sideSign = relAngle >= 0 ? 1 : -1;
                                    const wpAngle = bestEnzyme.rot + sideSign * 1.15;
                                    const wpDist = bestEnzyme.radius + s.radius + 14;
                                    targetX = bestEnzyme.x + Math.cos(wpAngle) * wpDist;
                                    targetY = bestEnzyme.y + Math.sin(wpAngle) * wpDist;
                                }

                                const dxT = targetX - s.x;
                                const dyT = targetY - s.y;
                                const distT = Math.hypot(dxT, dyT) || 1;
                                const pull = (0.06 + guideStrength * 0.22) / subSteps;

                                s.vx += (dxT / distT) * pull;
                                s.vy += (dyT / distT) * pull;
                            }
                        }
                    }
                }

                // 位移更新
                for (const e of this.enzymes) {
                    e.x += e.vx * step * 0.72 + (Math.random() - 0.5) * thermalJitter;
                    e.y += e.vy * step * 0.72 + (Math.random() - 0.5) * thermalJitter;
                    e.rot += e.vrot * step;
                    this.bounceWalls(e);
                }

                for (const s of this.substrates) {
                    s.x += s.vx * step * 1.0 + (Math.random() - 0.5) * thermalJitter * 0.6;
                    s.y += s.vy * step * 1.0 + (Math.random() - 0.5) * thermalJitter * 0.6;
                    s.rot += s.vrot * step;
                    this.bounceWalls(s);
                }

                for (const p of this.products) {
                    p.x += p.vx * step * 1.12 + (Math.random() - 0.5) * thermalJitter * 0.6;
                    p.y += p.vy * step * 1.12 + (Math.random() - 0.5) * thermalJitter * 0.6;
                    this.bounceWalls(p);
                }

                // 檢查是否正面撞入方形活性部位開口 → 形成「酶受質複合物」
                if (allowNewBinding && this.substrates.length > 0) {
                    for (const e of this.enzymes) {
                        if (e.denatured || e.boundSubstrate || e.cooldownSim > 0) continue;

                        for (let i = this.substrates.length - 1; i >= 0; i--) {
                            const s = this.substrates[i];
                            const dx = s.x - e.x;
                            const dy = s.y - e.y;
                            const dist = Math.hypot(dx, dy);

                            if (dist < e.radius + s.radius + 4) {
                                const angleToSub = Math.atan2(dy, dx);
                                const angleDiff = Math.abs(normalizeAngle(angleToSub - e.rot));

                                // 與對接保護角度一致（±48° 以內），消除臨界死角
                                if (angleDiff < 0.85) {
                                    e.boundSubstrate = s;
                                    e.bindTimerSim = 0;
                                    e.bindDurationSim = bindDurSim;
                                    this.substrates.splice(i, 1);

                                    this.effects.push({
                                        x: e.x,
                                        y: e.y - e.radius - 6,
                                        alpha: 1.0,
                                        text: "結合！",
                                        color: "#4ade80"
                                    });
                                    break;
                                }
                            }
                        }
                    }
                }

                // 彈性碰撞與防重疊分離
                const allParticles = [...this.enzymes, ...this.substrates, ...this.products];
                this.resolveElasticCollisions(allParticles, dockingPairs);

                // 保持粒子速度量級穩定；僅對趕進度的受質略放寬上限，確保 40°C 能準時完成
                for (const p of allParticles) {
                    const mag = Math.hypot(p.vx, p.vy);
                    const isGuided = guidedSubs.has(p);
                    const maxMag = isGuided ? 1.3 + guideStrength * 0.9 : 1.35;
                    const clampMag = isGuided ? 1.25 + guideStrength * 0.8 : 1.2;

                    if (mag < 0.55) {
                        const a = mag > 0.01 ? Math.atan2(p.vy, p.vx) : Math.random() * Math.PI * 2;
                        p.vx = Math.cos(a) * 0.9;
                        p.vy = Math.sin(a) * 0.9;
                    } else if (mag > maxMag) {
                        p.vx = (p.vx / mag) * clampMag;
                        p.vy = (p.vy / mag) * clampMag;
                    }
                }
            }

            // 4. 更新飄浮文字提示
            for (let i = this.effects.length - 1; i >= 0; i--) {
                this.effects[i].y -= dtSec * 14;
                this.effects[i].alpha -= dtSec * 1.1;
                if (this.effects[i].alpha <= 0) this.effects.splice(i, 1);
            }
        }

        /**
         * 完整 2D 彈性碰撞與重疊分離
         */
        resolveElasticCollisions(particles, dockingPairs) {
            const n = particles.length;
            for (let i = 0; i < n; i++) {
                const a = particles[i];
                for (let j = i + 1; j < n; j++) {
                    const b = particles[j];

                    // 若兩者正在正面對接進入活性部位，允許接近至觸發結合而不彈開
                    if (
                        dockingPairs &&
                        dockingPairs.has(a) &&
                        dockingPairs.has(b) &&
                        ((a.type === "enzyme" && b.type === "substrate") ||
                            (a.type === "substrate" && b.type === "enzyme"))
                    ) {
                        continue;
                    }

                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const dist = Math.hypot(dx, dy);
                    const minDist = a.radius + b.radius + 1;

                    if (dist < minDist) {
                        const nx = dist > 0.001 ? dx / dist : Math.cos(i + j);
                        const ny = dist > 0.001 ? dy / dist : Math.sin(i + j);
                        const overlap = minDist - dist;

                        const invMa = 1 / a.mass;
                        const invMb = 1 / b.mass;
                        const invSum = invMa + invMb;
                        a.x -= nx * overlap * (invMa / invSum);
                        a.y -= ny * overlap * (invMa / invSum);
                        b.x += nx * overlap * (invMb / invSum);
                        b.y += ny * overlap * (invMb / invSum);

                        const rvx = b.vx - a.vx;
                        const rvy = b.vy - a.vy;
                        const velAlongNormal = rvx * nx + rvy * ny;

                        if (velAlongNormal < 0) {
                            const restitution = 0.98;
                            const impulse = (-(1 + restitution) * velAlongNormal) / invSum;
                            const ix = impulse * nx;
                            const iy = impulse * ny;

                            a.vx -= ix * invMa;
                            a.vy -= iy * invMa;
                            b.vx += ix * invMb;
                            b.vy += iy * invMb;
                        }
                    }
                }
            }
        }

        bounceWalls(p) {
            const r = p.radius + 4;
            if (p.x < r) { p.x = r; p.vx = Math.abs(p.vx); }
            if (p.x > this.width - r) { p.x = this.width - r; p.vx = -Math.abs(p.vx); }
            if (p.y < r) { p.y = r; p.vy = Math.abs(p.vy); }
            if (p.y > this.height - r) { p.y = this.height - r; p.vy = -Math.abs(p.vy); }
        }

        /**
         * 繪製方形受質（澱粉）
         */
        drawSubstrateSquare(ctx, size, isBound) {
            const half = size / 2;
            ctx.fillStyle = isBound ? "#c084fc" : "#9333ea";
            ctx.strokeStyle = "#f3e8ff";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.rect(-half, -half, size, size);
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(0, -half + 2);
            ctx.lineTo(0, half - 2);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 2]);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        /**
         * 繪製微觀畫面
         */
        render() {
            const ctx = this.ctx;
            ctx.clearRect(0, 0, this.width, this.height);

            const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
            if (this.temp <= 10) {
                bgGrad.addColorStop(0, "#0c192c");
                bgGrad.addColorStop(1, "#172554");
            } else if (this.temp >= 65) {
                bgGrad.addColorStop(0, "#2a1215");
                bgGrad.addColorStop(1, "#1e1b2e");
            } else {
                bgGrad.addColorStop(0, "#0f172a");
                bgGrad.addColorStop(1, "#1e293b");
            }
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, this.width, this.height);

            // 1. 生成物（圓形麥芽糖）
            for (const p of this.products) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fillStyle = "#fbbf24";
                ctx.fill();
                ctx.strokeStyle = "#fef3c7";
                ctx.lineWidth = 1.2;
                ctx.stroke();
            }

            // 2. 自由受質（方形澱粉）
            for (const s of this.substrates) {
                ctx.save();
                ctx.translate(s.x, s.y);
                ctx.rotate(s.rot);
                this.drawSubstrateSquare(ctx, s.size, false);
                ctx.restore();
            }

            // 3. 酶分子（含方形活性部位與已結合的受質）
            for (const e of this.enzymes) {
                ctx.save();
                ctx.translate(e.x, e.y);
                ctx.rotate(e.rot);

                if (!e.denatured) {
                    const R = e.radius;
                    const halfPocket = 8;
                    const openAngle = Math.asin(halfPocket / R);
                    const pocketBackX = 5;

                    if (e.boundSubstrate) {
                        ctx.beginPath();
                        ctx.arc(0, 0, R + 5, 0, Math.PI * 2);
                        ctx.strokeStyle = "rgba(74, 222, 128, 0.78)";
                        ctx.lineWidth = 2.5;
                        ctx.stroke();
                    }

                    ctx.beginPath();
                    ctx.arc(0, 0, R, openAngle, Math.PI * 2 - openAngle);
                    ctx.lineTo(pocketBackX, -halfPocket);
                    ctx.lineTo(pocketBackX, halfPocket);
                    ctx.closePath();
                    ctx.fillStyle = e.boundSubstrate ? "#22c55e" : "#38bdf8";
                    ctx.fill();
                    ctx.strokeStyle = "#e0f2fe";
                    ctx.lineWidth = 1.6;
                    ctx.stroke();

                    if (e.boundSubstrate) {
                        ctx.save();
                        ctx.translate(pocketBackX + 8, 0);
                        this.drawSubstrateSquare(ctx, e.boundSubstrate.size, true);
                        ctx.restore();
                    }
                } else {
                    ctx.beginPath();
                    ctx.moveTo(-20, -9);
                    ctx.lineTo(-5, -19);
                    ctx.lineTo(14, -12);
                    ctx.lineTo(22, -2);
                    ctx.lineTo(12, 5);
                    ctx.lineTo(18, 14);
                    ctx.lineTo(-2, 18);
                    ctx.lineTo(-18, 11);
                    ctx.closePath();
                    ctx.fillStyle = "rgba(239, 68, 68, 0.82)";
                    ctx.fill();
                    ctx.strokeStyle = "#fecaca";
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.moveTo(-6, -4);
                    ctx.lineTo(4, 4);
                    ctx.moveTo(4, -4);
                    ctx.lineTo(-6, 4);
                    ctx.strokeStyle = "#7f1d1d";
                    ctx.lineWidth = 1.6;
                    ctx.stroke();
                }
                ctx.restore();
            }

            // 4. 結合／釋放文字提示
            for (const fx of this.effects) {
                ctx.save();
                ctx.globalAlpha = Math.max(0, fx.alpha);
                ctx.fillStyle = fx.color;
                ctx.font = "bold 11px sans-serif";
                ctx.textAlign = "center";
                ctx.fillText(fx.text, fx.x, fx.y);
                ctx.restore();
            }

            // 左上角温度浮水印
            ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
            ctx.fillRect(10, 10, 165, 25);
            ctx.fillStyle = "#e2e8f0";
            ctx.font = "600 12px sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(`目前水浴温度：${this.temp} °C`, 18, 26);
        }
    }

    return MoleculeSim;
})();