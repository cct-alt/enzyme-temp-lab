/**
 * model.js
 * 定義「温度對澱粉酶反應速率影響」的科學模型
 * 假設最適温度 = 37 °C，觀察時間上限 = 10.0 分鐘
 */
window.EnzymeLab = window.EnzymeLab || {};

window.EnzymeLab.Model = (function () {
    const MAX_TIME_MIN = 10.0;
    const OPTIMUM_TEMP = 37;
    const STANDARD_TEMPS = [0, 20, 40, 60, 80, 100];

    // 點滴板 10 個凹槽對應的標準取樣時間（分鐘）
    const WELL_TIMES = [0.5, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0];

    // 理論速率關鍵錨點：[温度 °C, 相對反應速率 1/T (min⁻¹)]
    const RATE_ANCHORS = [
        [0, 0.0],
        [5, 0.03],
        [10, 0.09],
        [15, 0.16],
        [20, 0.25],
        [25, 0.38],
        [30, 0.56],
        [35, 0.73],
        [37, 0.77],
        [40, 0.67],
        [45, 0.53],
        [50, 0.40],
        [55, 0.29],
        [60, 0.20],
        [65, 0.11],
        [70, 0.04],
        [75, 0.0],
        [80, 0.0],
        [100, 0.0]
    ];

    function getTheoreticalRate(temp) {
        const t = Math.max(0, Math.min(100, temp));
        for (let i = 0; i < RATE_ANCHORS.length - 1; i++) {
            const [t0, r0] = RATE_ANCHORS[i];
            const [t1, r1] = RATE_ANCHORS[i + 1];
            if (t >= t0 && t <= t1) {
                const ratio = (t - t0) / (t1 - t0);
                return r0 + (r1 - r0) * ratio;
            }
        }
        return 0;
    }

    /**
     * 計算變性比例 (0.0 ~ 1.0)
     * <= 37°C 不變性；38~40°C 約 6~10%（1 個酶變性）；60°C 約 64%（6 個）；>= 75°C 完全變性
     */
    function getDenaturedRatio(temp) {
        if (temp <= OPTIMUM_TEMP) return 0;
        if (temp >= 75) return 1;
        const norm = (temp - OPTIMUM_TEMP) / (75 - OPTIMUM_TEMP);
        return Math.min(1, Math.max(0.06, Math.pow(norm, 0.9)));
    }

    /**
     * 顯著區分各温度下的粒子移動速率（像素/幀基準）
     * 0°C ≈ 0.04（幾乎靜止）
     * 20°C ≈ 0.26（緩慢漂移）
     * 40°C ≈ 0.64（明顯活躍）
     * 60°C ≈ 1.17（快速移動）
     * 80°C ≈ 1.84（高速碰撞）
     * 100°C ≈ 2.65（劇烈運動）
     */
    function getKineticSpeed(temp) {
        const t = Math.max(0, Math.min(100, temp)) / 100;
        return 0.04 + 0.55 * t + 2.06 * Math.pow(t, 1.85);
    }

    /**
     * 將數值格式化為三位有效數字
     */
    function formatRate3SF(rate) {
        if (!rate || rate <= 0) return "0";
        return Number(rate).toPrecision(3);
    }

    /**
     * 取得完整實驗參數
     */
    function getSimulationParams(temp, forcedDenaturedRatio = null) {
        const denaturedRatio =
            forcedDenaturedRatio !== null ? forcedDenaturedRatio : getDenaturedRatio(temp);

        let rate = getTheoreticalRate(temp);
        if (forcedDenaturedRatio !== null && forcedDenaturedRatio >= 0.99) {
            rate = 0;
        }

        const willFinish = rate >= 1 / MAX_TIME_MIN;
        const disappearTime = willFinish ? Number((1 / rate).toFixed(1)) : null;

        // 只要仍有反應速率（rate > 0），微觀動畫即允許正常酶緩慢催化，並確保 10 分鐘內不會完全清空
        const simTargetTime = willFinish
            ? disappearTime
            : rate > 0
                ? Number(Math.max(MAX_TIME_MIN * 1.35, 1 / rate).toFixed(1))
                : null;

        const exactRate = willFinish ? 1 / disappearTime : 0;
        const expectedRateStr = willFinish ? formatRate3SF(exactRate) : "0";
        const expectedRateNum = Number(expectedRateStr);

        return {
            temp,
            exactRate,
            expectedRateStr,
            rate: expectedRateNum,
            willFinish,
            disappearTime,
            simTargetTime,
            denaturedRatio,
            kineticSpeed: getKineticSpeed(temp),
            statusLabel: getStatusLabel(temp, denaturedRatio, willFinish),
            kineticLabel: getKineticLabel(temp)
        };
    }

    function getStatusLabel(temp, denaturedRatio, willFinish) {
        if (denaturedRatio >= 0.95) return "酶已完全變性（不可逆）";
        if (denaturedRatio > 0.15) return "部分酶已變性，活性下降";
        if (temp > OPTIMUM_TEMP && denaturedRatio > 0) return "少量酶開始變性，速率減慢";
        if (temp >= 35 && temp <= OPTIMUM_TEMP) return "活性極高（接近最適温度）";
        if (!willFinish && temp <= 10) return "低温不活躍（可逆）";
        return "分子動能較低，反應較慢";
    }

    function getKineticLabel(temp) {
        if (temp <= 5) return "極低（幾乎靜止）";
        if (temp <= 25) return "較低（緩慢移動）";
        if (temp <= 45) return "活躍";
        if (temp <= 70) return "高（快速移動）";
        return "極高（劇烈碰撞）";
    }

    /**
     * 碘液顏色：只區分藍黑色（含澱粉）與棕色（澱粉已消失）
     */
    function getIodineColor(starchFraction) {
        if (starchFraction <= 0.02) {
            return "#d97706"; // 棕色（澱粉已消失）
        }
        return "#1e1b4b"; // 藍黑色（含澱粉）
    }

    return {
        MAX_TIME_MIN,
        OPTIMUM_TEMP,
        STANDARD_TEMPS,
        WELL_TIMES,
        getTheoreticalRate,
        getDenaturedRatio,
        getKineticSpeed,
        formatRate3SF,
        getSimulationParams,
        getIodineColor
    };
})();
