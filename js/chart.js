/**
 * chart.js
 * 即時繪製「温度 (°C) vs 相對反應速率 (1/T)」座標圖
 * （已移除理論曲線疊加與原理解說，只繪製學生經計算驗證後的實驗數據點）
 */
window.EnzymeLab = window.EnzymeLab || {};

window.EnzymeLab.RateChart = (function () {
    class RateChart {
        constructor(canvas) {
            this.canvas = canvas;
            this.ctx = canvas.getContext("2d");
            this.dataPoints = []; // [{ temp, rate, isCustom }]
            this.highlightTemp = null;

            this.resize();
            window.addEventListener("resize", () => {
                this.resize();
                this.render();
            });
        }

        resize() {
            const rect = this.canvas.parentElement.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            this.width = Math.max(300, rect.width);
            this.height = Math.max(260, rect.height);
            this.canvas.width = this.width * dpr;
            this.canvas.height = this.height * dpr;
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        setData(points, highlightTemp = null) {
            this.dataPoints = points.slice().sort((a, b) => a.temp - b.temp);
            this.highlightTemp = highlightTemp;
            this.render();
        }

        render() {
            const ctx = this.ctx;
            const W = this.width;
            const H = this.height;
            const pad = { top: 28, right: 26, bottom: 48, left: 60 };
            const plotW = W - pad.left - pad.right;
            const plotH = H - pad.top - pad.bottom;
            const maxRate = 0.9;

            const toX = (temp) => pad.left + (temp / 100) * plotW;
            const toY = (rate) => pad.top + plotH - (rate / maxRate) * plotH;

            ctx.clearRect(0, 0, W, H);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, W, H);

            // 格線
            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = 1;
            for (let t = 0; t <= 100; t += 20) {
                const x = toX(t);
                ctx.beginPath();
                ctx.moveTo(x, pad.top);
                ctx.lineTo(x, pad.top + plotH);
                ctx.stroke();
            }
            for (let r = 0; r <= 0.81; r += 0.2) {
                const y = toY(r);
                ctx.beginPath();
                ctx.moveTo(pad.left, y);
                ctx.lineTo(pad.left + plotW, y);
                ctx.stroke();
            }

            // 坐標軸
            ctx.strokeStyle = "#334155";
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(pad.left, pad.top);
            ctx.lineTo(pad.left, pad.top + plotH);
            ctx.lineTo(pad.left + plotW, pad.top + plotH);
            ctx.stroke();

            // X 軸刻度與標題
            ctx.fillStyle = "#475569";
            ctx.font = "12px sans-serif";
            ctx.textAlign = "center";
            for (let t = 0; t <= 100; t += 20) {
                ctx.fillText(`${t}`, toX(t), pad.top + plotH + 18);
            }
            ctx.font = "bold 12px sans-serif";
            ctx.fillText("温度 (°C)", pad.left + plotW / 2, H - 10);

            // Y 軸刻度與標題
            ctx.textAlign = "right";
            ctx.font = "12px sans-serif";
            for (let r = 0; r <= 0.81; r += 0.2) {
                ctx.fillText(r.toFixed(1), pad.left - 8, toY(r) + 4);
            }
            ctx.save();
            ctx.translate(16, pad.top + plotH / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = "center";
            ctx.font = "bold 12px sans-serif";
            ctx.fillText("相對反應速率 1/T (min⁻¹)", 0, 0);
            ctx.restore();

            // 尚無驗證數據時的柔和提示
            if (this.dataPoints.length === 0) {
                ctx.fillStyle = "#94a3b8";
                ctx.font = "13px sans-serif";
                ctx.textAlign = "center";
                ctx.fillText("完成實驗並在上方表格計算正確的 1/T 後，數據點會繪製於此", pad.left + plotW / 2, pad.top + plotH / 2);
                return;
            }

            // 連接已驗證的數據點
            if (this.dataPoints.length >= 2) {
                ctx.beginPath();
                this.dataPoints.forEach((pt, idx) => {
                    const x = toX(pt.temp);
                    const y = toY(pt.rate);
                    if (idx === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                });
                ctx.strokeStyle = "#2563eb";
                ctx.lineWidth = 2.4;
                ctx.stroke();
            }

            // 繪製各數據點
            this.dataPoints.forEach((pt) => {
                const x = toX(pt.temp);
                const y = toY(pt.rate);
                const isCurrent = this.highlightTemp === pt.temp;

                ctx.save();
                if (isCurrent) {
                    ctx.beginPath();
                    ctx.arc(x, y, 11, 0, Math.PI * 2);
                    ctx.fillStyle = "rgba(37, 99, 235, 0.2)";
                    ctx.fill();
                }

                ctx.beginPath();
                if (pt.isCustom) {
                    // 自由調温點用紫色菱形表示
                    ctx.moveTo(x, y - 6.5);
                    ctx.lineTo(x + 6.5, y);
                    ctx.lineTo(x, y + 6.5);
                    ctx.lineTo(x - 6.5, y);
                    ctx.closePath();
                    ctx.fillStyle = "#7c3aed";
                } else {
                    // 標準點用藍色圓點表示
                    ctx.arc(x, y, 5.8, 0, Math.PI * 2);
                    ctx.fillStyle = "#2563eb";
                }
                ctx.fill();
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 1.6;
                ctx.stroke();

                // 顯示三位有效數字標註
                ctx.fillStyle = "#0f172a";
                ctx.font = "bold 10.5px sans-serif";
                ctx.textAlign = "center";
                const labelY = y < pad.top + 22 ? y + 17 : y - 10;
                const displayLabel = pt.rate === 0 ? "0" : window.EnzymeLab.Model.formatRate3SF(pt.rate);
                ctx.fillText(displayLabel, x, labelY);
                ctx.restore();
            });
        }
    }

    return RateChart;
})();