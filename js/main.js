/**
 * main.js
 * 主控制器：
 * - 大螢幕水浴温度平衡過場（所有温度統一淺藍色水）
 * - 點滴板刻度顯示「分鐘」，且嚴格只顯示至實際反應時間為止
 * - 確保所有紫色澱粉經真實鎖鑰結合分解為麥芽糖後才結束實驗
 * - 互動式 1/T 計算檢查（三位有效數字）、移回 40°C 驗證與自由調温模式
 */
(function () {
    const Model = window.EnzymeLab.Model;
    const MoleculeSim = window.EnzymeLab.MoleculeSim;
    const RateChart = window.EnzymeLab.RateChart;

    const dom = {
        standardBtns: document.querySelectorAll("#standardTempButtons .temp-btn"),
        progressText: document.getElementById("progressText"),
        phaseBadge: document.getElementById("phaseBadge"),
        bathTempDisplay: document.getElementById("bathTempDisplay"),
        timerDisplay: document.getElementById("timerDisplay"),
        equilibrationOverlay: document.getElementById("equilibrationOverlay"),
        eqModalTitle: document.getElementById("eqModalTitle"),
        eqText: document.getElementById("eqText"),
        eqProgress: document.getElementById("eqProgress"),
        btnEqPause: document.getElementById("btnEqPause"),
        btnEqSkip: document.getElementById("btnEqSkip"),
        svgIceGroup: document.getElementById("svgIceGroup"),
        svgSteamGroup: document.getElementById("svgSteamGroup"),
        svgTubeStarch: document.getElementById("svgTubeStarch"),
        svgTubeEnzymeLiquid: document.getElementById("svgTubeEnzymeLiquid"),
        svgTubeEnzymeLabel: document.getElementById("svgTubeEnzymeLabel"),
        svgTempLabel: document.getElementById("svgTempLabel"),
        svgMixArrow: document.getElementById("svgMixArrow"),
        spottingTile: document.getElementById("spottingTile"),
        resultBanner: document.getElementById("resultBanner"),
        resultText: document.getElementById("resultText"),
        resultActions: document.getElementById("resultActions"),
        statActiveEnz: document.getElementById("statActiveEnz"),
        statDenaturedEnz: document.getElementById("statDenaturedEnz"),
        statKinetic: document.getElementById("statKinetic"),
        dataTableBody: document.getElementById("dataTableBody"),
        chartFooter: document.getElementById("chartFooter"),
        speedBtns: document.querySelectorAll(".speed-btn"),
        btnPause: document.getElementById("btnPause"),
        btnResetAll: document.getElementById("btnResetAll"),
        freeModePanel: document.getElementById("freeModePanel"),
        freeModeTitle: document.getElementById("freeModeTitle"),
        btnTeacherUnlock: document.getElementById("btnTeacherUnlock"),
        freeSliderRow: document.getElementById("freeSliderRow"),
        tempSlider: document.getElementById("tempSlider"),
        sliderVal: document.getElementById("sliderVal"),
        btnRunCustom: document.getElementById("btnRunCustom")
    };

    const molSim = new MoleculeSim(document.getElementById("moleculeCanvas"));
    const chart = new RateChart(document.getElementById("chartCanvas"));

    const state = {
        speedMultiplier: 1,
        isPaused: false,
        phase: "idle", // idle | equilibrating | running | finished
        currentParams: null,
        isTransferVerify: false,
        transferOriginTemp: null,
        eqTimer: 0,
        simMinutes: 0,
        filledWellCount: 0,
        endpointWellMarked: false,
        records: new Map(),
        freeModeUnlocked: false
    };

    function initSpottingTile() {
        dom.spottingTile.innerHTML = "";
        Model.WELL_TIMES.forEach((t, idx) => {
            const item = document.createElement("div");
            item.className = "well-item";
            item.innerHTML = `
                <div class="well-circle" id="well-${idx}"></div>
                <span class="well-label" id="well-label-${idx}">${t.toFixed(1)}分鐘</span>
            `;
            dom.spottingTile.appendChild(item);
        });
    }

    function resetSpottingTile() {
        Model.WELL_TIMES.forEach((t, idx) => {
            const el = document.getElementById(`well-${idx}`);
            const labelEl = document.getElementById(`well-label-${idx}`);
            if (el) {
                el.style.backgroundColor = "#ffffff";
                el.classList.remove("filled", "endpoint");
            }
            if (labelEl) {
                labelEl.textContent = `${t.toFixed(1)}分鐘`;
            }
        });
        state.filledWellCount = 0;
        state.endpointWellMarked = false;
    }

    /**
     * 更新大螢幕水浴温度平衡圖示（水色永遠維持淺藍色 #bae6fd）
     */
    function updateEquilibrationVisual(temp, isMixingStep) {
        dom.svgTempLabel.textContent = `${temp} °C`;
        dom.eqModalTitle.textContent = state.isTransferVerify
            ? `可逆性驗證：移至 ${temp} °C 水浴平衡`
            : `實驗前步驟：${temp} °C 水浴温度平衡`;

        // 所有温度水色統一淺藍色，只以冰塊與蒸氣區分冰水浴及高溫水浴
        dom.svgIceGroup.classList.toggle("hidden", temp > 5);
        dom.svgSteamGroup.classList.toggle("hidden", temp < 60);

        if (state.isTransferVerify) {
            // 移回 40°C 驗證：原本已經是混合試管，只顯示單支試管置於淺藍色 40°C 水浴
            dom.svgTubeStarch.classList.add("hidden");
            dom.svgMixArrow.classList.add("hidden");
            dom.svgTubeEnzymeLabel.textContent = `原 ${state.transferOriginTemp} °C 混合試管`;
            dom.svgTubeEnzymeLiquid.setAttribute("fill", "#818cf8");
            dom.eqText.innerHTML = isMixingStep
                ? `🧪 <strong>準備開始測試：</strong>試管已達致 <strong>${temp} °C</strong>，現在重新觀察碘液變化並開始計時！`
                : `🌡️ <strong>步驟 1/2（温度平衡）：</strong>將原本置於 <strong>${state.transferOriginTemp} °C</strong> 的反應試管移入 <strong>40 °C</strong> 水浴中等待温度平衡...`;
        } else {
            dom.svgTubeStarch.classList.remove("hidden");
            dom.svgTubeEnzymeLabel.textContent = "澱粉酶溶液";
            dom.svgTubeEnzymeLiquid.setAttribute("fill", "#38bdf8");

            if (isMixingStep) {
                dom.svgTubeStarch.classList.add("mixing");
                dom.svgMixArrow.classList.remove("hidden");
                dom.eqText.innerHTML =
                    `🧪 <strong>步驟 2/2（混合反應）：</strong>兩支試管均已達致 <strong>${temp} °C</strong>，現在將澱粉溶液倒入澱粉酶溶液中混合並立即開始計時！`;
            } else {
                dom.svgTubeStarch.classList.remove("mixing");
                dom.svgMixArrow.classList.add("hidden");
                dom.eqText.innerHTML =
                    `🌡️ <strong>步驟 1/2（温度平衡）：</strong>將澱粉溶液與澱粉酶溶液分開置於 <strong>${temp} °C</strong> 水浴中預熱 5 分鐘，確保兩者先達致相同目標温度...`;
            }
        }
    }

    function beginReactionPhase() {
        dom.equilibrationOverlay.classList.add("hidden");
        state.phase = "running";
        molSim.isRunning = true;
        setPhaseBadge(state.isTransferVerify ? "verify" : "running", "反應進行中...");
    }

    /**
     * 啟動一次實驗
     */
    function startExperiment(temp, options = {}) {
        const { isTransfer = false, originTemp = null, forcedDenaturedRatio = null } = options;

        state.isPaused = false;
        dom.btnPause.disabled = false;
        dom.btnPause.textContent = "⏸ 暫停";
        dom.btnEqPause.textContent = "⏸ 暫停講解";

        state.isTransferVerify = isTransfer;
        state.transferOriginTemp = originTemp;
        state.currentParams = Model.getSimulationParams(temp, forcedDenaturedRatio);
        state.simMinutes = 0;
        state.eqTimer = 0;

        resetSpottingTile();
        dom.resultBanner.classList.add("hidden");

        dom.standardBtns.forEach((btn) => {
            const t = Number(btn.dataset.temp);
            btn.classList.toggle("active", !isTransfer && t === temp);
        });

        dom.bathTempDisplay.textContent = `${temp} °C`;
        dom.timerDisplay.innerHTML = `0.0 <small>分鐘</small>`;

        molSim.setupExperiment(temp, state.currentParams.denaturedRatio, isTransfer);
        molSim.isPaused = false;
        molSim.isRunning = false;
        updateMicroStats();

        // 開啟大螢幕温度平衡水浴視窗
        state.phase = "equilibrating";
        dom.equilibrationOverlay.classList.remove("hidden");
        dom.eqProgress.style.width = "0%";
        updateEquilibrationVisual(temp, false);
        setPhaseBadge(isTransfer ? "verify" : "running", "步驟 1：水浴温度平衡中...");
    }

    function updateMicroStats() {
        const counts = molSim.getEnzymeCounts();
        dom.statActiveEnz.textContent = `${counts.active} / ${counts.total}`;
        dom.statDenaturedEnz.textContent = `${counts.denatured}`;
        dom.statKinetic.textContent = state.currentParams ? state.currentParams.kineticLabel : "--";
    }

    function setPhaseBadge(type, text) {
        dom.phaseBadge.className = `badge badge-${type}`;
        dom.phaseBadge.textContent = text;
    }

    /**
     * 檢查學生在數據表輸入的 1/T（取三位有效數字）
     */
    function checkStudentAnswer(temp, rawValue) {
        const rec = state.records.get(temp);
        if (!rec) return;

        const trimmed = rawValue.trim();
        rec.userInput = trimmed;

        if (trimmed === "") {
            rec.feedbackType = "error";
            rec.feedbackHtml = "請先輸入計算結果再按「檢查」。";
            renderDataTable();
            return;
        }

        const numVal = Number(trimmed);
        if (Number.isNaN(numVal) || numVal < 0) {
            rec.feedbackType = "error";
            rec.feedbackHtml = "請輸入有效的數字（例如 0.250 或 0）。";
            renderDataTable();
            return;
        }

        if (rec.time === null) {
            if (numVal === 0) {
                rec.verified = true;
                rec.plotted = true;
                rec.feedbackType = "ok";
                rec.feedbackHtml = "正確！澱粉未消失，相對速率為 0，已描點於下方圖表。";
                renderDataTable();
                updateChart(temp);
            } else {
                rec.feedbackType = "error";
                rec.feedbackHtml =
                    `不正確。<br><strong>計算步驟：</strong>澱粉在 10 分鐘內沒有消失，代表反應沒有明顯進行，因此相對速率為 <strong>0</strong>。`;
                renderDataTable();
            }
            return;
        }

        const exact = 1 / rec.time;
        const expectedStr = Model.formatRate3SF(exact);
        const expectedNum = Number(expectedStr);
        const isExactTerminating = Math.abs(exact - expectedNum) < 1e-12;
        const isCorrect =
            trimmed === expectedStr ||
            (isExactTerminating && Math.abs(numVal - expectedNum) < 1e-12);

        if (isCorrect) {
            rec.verified = true;
            rec.plotted = true;
            rec.feedbackType = "ok";
            rec.feedbackHtml =
                trimmed === expectedStr
                    ? `正確！已於下方圖表描點。`
                    : `正確！（以三位有效數字表示為 ${expectedStr}，已於圖表描點）`;
            renderDataTable();
            updateChart(temp);
        } else {
            const exactPreview = isExactTerminating ? String(exact) : `${exact.toFixed(5)}...`;
            rec.feedbackType = "error";
            rec.feedbackHtml =
                `不正確。<br><strong>計算步驟：</strong>1 ÷ ${rec.time.toFixed(1)} = ${exactPreview} ≈ <strong>${expectedStr}</strong>（取三位有效數字）`;
            renderDataTable();
        }
    }

    function applyCorrectAnswer(temp) {
        const rec = state.records.get(temp);
        if (!rec) return;
        rec.userInput = rec.expectedRateStr;
        rec.verified = true;
        rec.plotted = true;
        rec.feedbackType = "ok";
        rec.feedbackHtml = `已套用正確答案（${rec.expectedRateStr}）並繪製於下方圖表。`;
        renderDataTable();
        updateChart(temp);
    }

    /**
     * 確保點滴板在終點正確標示為棕色，且絕不顯示任何超過 disappearTime 的凹槽
     */
    function markFinalEndpointWell(disappearTime) {
        if (state.endpointWellMarked) return;

        // 檢查最後一個已填色的凹槽是否已經正好是 disappearTime（例如 1.5、4.0、5.0 分鐘）
        if (state.filledWellCount > 0) {
            const lastIdx = state.filledWellCount - 1;
            if (Math.abs(Model.WELL_TIMES[lastIdx] - disappearTime) < 1e-6) {
                const lastWell = document.getElementById(`well-${lastIdx}`);
                if (lastWell) {
                    lastWell.style.backgroundColor = Model.getIodineColor(0);
                    lastWell.classList.add("filled", "endpoint");
                }
                state.endpointWellMarked = true;
                return;
            }
        }

        // 若為自由調温的非固定時間（例如 37°C 的 1.3 分鐘），改寫下一格標籤為實際終點時間並標示棕色
        if (state.filledWellCount < Model.WELL_TIMES.length) {
            const idx = state.filledWellCount;
            const wellEl = document.getElementById(`well-${idx}`);
            const labelEl = document.getElementById(`well-label-${idx}`);
            if (labelEl) labelEl.textContent = `${disappearTime.toFixed(1)}分鐘`;
            if (wellEl) {
                wellEl.style.backgroundColor = Model.getIodineColor(0);
                wellEl.classList.add("filled", "endpoint");
            }
            state.filledWellCount++;
            state.endpointWellMarked = true;
        }
    }

    /**
     * 實驗結束處理（僅在所有澱粉真實完成催化分解後，或達 10 分鐘上限時呼叫）
     */
    function finishExperiment() {
        state.phase = "finished";
        molSim.isRunning = false;
        dom.btnPause.disabled = true;

        const p = state.currentParams;
        const isFinishedStarch = p.willFinish;

        if (isFinishedStarch) {
            dom.timerDisplay.innerHTML = `${p.disappearTime.toFixed(1)} <small>分鐘</small>`;
            markFinalEndpointWell(p.disappearTime);
        }

        if (state.isTransferVerify) {
            setPhaseBadge("verify", "驗證完成");
            dom.resultBanner.classList.remove("hidden", "info", "success", "warning");
            dom.resultActions.innerHTML = "";

            if (isFinishedStarch) {
                dom.resultBanner.classList.add("success");
                dom.resultText.innerHTML =
                    `✅ <strong>驗證結果（可逆）：</strong>原本置於 ${state.transferOriginTemp} °C 的試管移至 40 °C 後，澱粉在 <strong>${p.disappearTime.toFixed(1)} 分鐘</strong>內消失（碘液變為棕色）！證明低温只會令澱粉酶<strong>不活躍</strong>，其方形活性部位完好無損，升温後可回復催化功能。`;
            } else {
                dom.resultBanner.classList.add("warning");
                dom.resultText.innerHTML =
                    `❌ <strong>驗證結果（不可逆變性）：</strong>原本置於 ${state.transferOriginTemp} °C 的試管即使降回 40 °C，碘液依然維持藍黑色，澱粉<strong>沒有消失</strong>！微觀動畫中酶的活性部位已永久變形，高溫導致的<strong>變性是不可逆轉的</strong>。`;
            }
            return;
        }

        const isCustom = !Model.STANDARD_TEMPS.includes(p.temp);
        const existing = state.records.get(p.temp);
        if (!existing) {
            state.records.set(p.temp, {
                temp: p.temp,
                time: p.disappearTime,
                rate: p.rate,
                expectedRateStr: p.expectedRateStr,
                statusLabel: p.statusLabel,
                isCustom,
                userInput: "",
                verified: false,
                plotted: false,
                feedbackType: null,
                feedbackHtml: ""
            });
        }

        updateProgress();
        renderDataTable();
        updateChart(existing && existing.plotted ? p.temp : null);
        setPhaseBadge("done", "實驗完成，請計算 1/T");

        dom.resultBanner.classList.remove("hidden", "info", "success", "warning");
        dom.resultActions.innerHTML = "";

        if (isFinishedStarch) {
            dom.resultBanner.classList.add("success");
            dom.resultText.innerHTML =
                `✅ <strong>${p.temp} °C 完成：</strong>澱粉在 <strong>${p.disappearTime.toFixed(1)} 分鐘</strong>後完全消失（碘液呈棕色）。請到右側數據表計算相對速率 <strong>1 / ${p.disappearTime.toFixed(1)}</strong>（取三位有效數字）並按「檢查」！` +
                (p.temp === 60
                    ? " 注意：60 °C 時分子移動比 40 °C 更快，但大部分酶已變性，故反應時間反而變長。"
                    : "");
        } else {
            dom.resultBanner.classList.add(p.temp <= 10 ? "info" : "warning");
            dom.resultText.innerHTML =
                p.temp <= 10
                    ? `❄️ <strong>${p.temp} °C（澱粉沒有消失）：</strong>10 分鐘後碘液仍呈藍黑色。這是因為低温下分子動能極低，澱粉酶<strong>不活躍</strong>，但活性部位並未受損。請在右側數據表輸入相對速率（0）。`
                    : p.denaturedRatio >= 0.95
                        ? `🔥 <strong>${p.temp} °C（澱粉沒有消失）：</strong>10 分鐘後碘液仍呈藍黑色。這是因為高溫令澱粉酶的活性部位形狀改變而<strong>變性</strong>，喪失催化功能。請在右側數據表輸入相對速率（0）。`
                        : `🔥 <strong>${p.temp} °C（澱粉未完全消失）：</strong>10 分鐘後碘液仍呈藍黑色。雖然仍有少量正常酶緩慢催化部分澱粉，但因大部分澱粉酶已<strong>變性</strong>，10 分鐘內未能把全部澱粉分解完畢。請在右側數據表輸入相對速率（0）。`;

            const verifyBtn = document.createElement("button");
            verifyBtn.className = "btn btn-primary btn-sm";
            verifyBtn.textContent = `🔬 將此 ${p.temp} °C 試管移至 40 °C 水浴再測試（驗證可逆性）`;
            verifyBtn.addEventListener("click", () => {
                startExperiment(40, {
                    isTransfer: true,
                    originTemp: p.temp,
                    forcedDenaturedRatio: p.denaturedRatio
                });
            });
            dom.resultActions.appendChild(verifyBtn);
        }
    }

    function updateProgress() {
        let stdCompleted = 0;
        dom.standardBtns.forEach((btn) => {
            const t = Number(btn.dataset.temp);
            const done = state.records.has(t);
            btn.classList.toggle("completed", done);
            if (done) stdCompleted++;
        });
        dom.progressText.textContent = `已完成 ${stdCompleted} / 6`;

        if (stdCompleted === 6 && !state.freeModeUnlocked) {
            unlockFreeMode("🎉 已完成全部 6 組標準實驗！自由調温模式已解鎖，試試在 20°C–60°C 之間找出真正的最適温度：");
        }
    }

    function renderDataTable() {
        const sorted = Array.from(state.records.values()).sort((a, b) => a.temp - b.temp);
        if (sorted.length === 0) {
            dom.dataTableBody.innerHTML = `<tr class="empty-row"><td colspan="4">尚未有實驗數據，請從左側選擇温度開始測試。</td></tr>`;
            return;
        }

        dom.dataTableBody.innerHTML = "";
        sorted.forEach((rec) => {
            const tr = document.createElement("tr");
            if (rec.isCustom) tr.className = "custom-row";

            const tdTemp = document.createElement("td");
            tdTemp.innerHTML = `<strong>${rec.temp} °C</strong> ${rec.isCustom ? "<small>(自選)</small>" : ""}`;

            const tdTime = document.createElement("td");
            tdTime.textContent = rec.time !== null ? `${rec.time.toFixed(1)} 分鐘` : "> 10.0（沒有消失）";

            const tdRate = document.createElement("td");
            if (rec.verified) {
                tdRate.innerHTML = `
                    <div class="rate-verified">✅ ${rec.expectedRateStr}</div>
                    ${rec.feedbackHtml ? `<div class="rate-feedback ok">${rec.feedbackHtml}</div>` : ""}
                `;
            } else {
                const group = document.createElement("div");
                group.className = "rate-input-group";

                const input = document.createElement("input");
                input.type = "text";
                input.className = "rate-input";
                input.placeholder = rec.time === null ? "填 0" : "例：0.250";
                input.value = rec.userInput || "";
                input.addEventListener("input", (e) => {
                    rec.userInput = e.target.value;
                });
                input.addEventListener("keydown", (e) => {
                    if (e.key === "Enter") {
                        checkStudentAnswer(rec.temp, input.value);
                    }
                });

                const btnCheck = document.createElement("button");
                btnCheck.className = "btn btn-primary btn-xs";
                btnCheck.textContent = "檢查";
                btnCheck.addEventListener("click", () => {
                    checkStudentAnswer(rec.temp, input.value);
                });

                group.appendChild(input);
                group.appendChild(btnCheck);
                tdRate.appendChild(group);

                if (rec.feedbackHtml) {
                    const fb = document.createElement("div");
                    fb.className = `rate-feedback ${rec.feedbackType === "error" ? "error" : "ok"}`;
                    fb.innerHTML = rec.feedbackHtml;

                    if (rec.feedbackType === "error") {
                        const br = document.createElement("br");
                        const btnApply = document.createElement("button");
                        btnApply.className = "btn btn-success btn-xs apply-btn";
                        btnApply.textContent = `填入正確答案 (${rec.expectedRateStr}) 並描點`;
                        btnApply.addEventListener("click", () => applyCorrectAnswer(rec.temp));
                        fb.appendChild(br);
                        fb.appendChild(btnApply);
                    }
                    tdRate.appendChild(fb);
                }
            }

            const tdStatus = document.createElement("td");
            tdStatus.textContent = rec.statusLabel;

            tr.appendChild(tdTemp);
            tr.appendChild(tdTime);
            tr.appendChild(tdRate);
            tr.appendChild(tdStatus);
            dom.dataTableBody.appendChild(tr);
        });
    }

    function updateChart(highlightTemp) {
        const plottedPoints = Array.from(state.records.values()).filter((r) => r.plotted);
        chart.setData(plottedPoints, highlightTemp);
    }

    function unlockFreeMode(message) {
        state.freeModeUnlocked = true;
        dom.freeModePanel.classList.add("unlocked");
        dom.freeModeTitle.textContent = message;
        dom.btnTeacherUnlock.classList.add("hidden");
        dom.freeSliderRow.classList.remove("hidden");
        dom.chartFooter.textContent =
            "🔍 探究挑戰：標準數據只測到 40°C，真正的最適温度真的是 40°C 嗎？用自由調温滑桿加測 30°C、35°C、37°C、45°C 看看！";
    }

    function togglePause() {
        if (state.phase !== "running" && state.phase !== "equilibrating") return;
        state.isPaused = !state.isPaused;
        molSim.isPaused = state.isPaused;
        dom.btnPause.textContent = state.isPaused ? "▶ 繼續" : "⏸ 暫停";
        dom.btnEqPause.textContent = state.isPaused ? "▶ 繼續步驟" : "⏸ 暫停講解";
    }

    /**
     * 主動畫迴圈
     */
    let lastFrameTime = performance.now();

    function tick(now) {
        const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
        lastFrameTime = now;

        let simDeltaMin = 0;

        if (!state.isPaused) {
            if (state.phase === "equilibrating") {
                // 大螢幕水浴温度平衡：1x 速度下停留 4.5 秒（前 70% 預熱平衡，後 30% 傾倒混合）
                const eqDuration = Math.max(1.4, 4.5 / Math.sqrt(state.speedMultiplier));
                state.eqTimer += dtSec;
                const ratio = Math.min(1, state.eqTimer / eqDuration);
                dom.eqProgress.style.width = `${ratio * 100}%`;

                if (ratio >= 0.70) {
                    updateEquilibrationVisual(state.currentParams.temp, true);
                    setPhaseBadge(state.isTransferVerify ? "verify" : "running", "步驟 2：混合溶液，準備計時...");
                }

                if (state.eqTimer >= eqDuration) {
                    beginReactionPhase();
                }
            } else if (state.phase === "running") {
                // 1x 速度下：1 秒真實時間 = 0.22 分鐘模擬時間
                simDeltaMin = dtSec * 0.22 * state.speedMultiplier;
                state.simMinutes += simDeltaMin;

                const p = state.currentParams;
                const displayMin = p.willFinish
                    ? Math.min(p.disappearTime, state.simMinutes)
                    : Math.min(Model.MAX_TIME_MIN, state.simMinutes);
                dom.timerDisplay.innerHTML = `${displayMin.toFixed(1)} <small>分鐘</small>`;

                // 嚴格只更新「<= 實際反應時間」的點滴板凹槽（絕不多顯示超時的測試結果）
                const wellLimit = p.willFinish
                    ? Math.min(state.simMinutes, p.disappearTime)
                    : Math.min(state.simMinutes, Model.MAX_TIME_MIN);

                while (
                    state.filledWellCount < Model.WELL_TIMES.length &&
                    wellLimit >= Model.WELL_TIMES[state.filledWellCount] - 1e-6
                ) {
                    const wellIdx = state.filledWellCount;
                    const wellTime = Model.WELL_TIMES[wellIdx];
                    const isAtOrPastEnd = p.willFinish && wellTime >= p.disappearTime - 1e-6;
                    const fracAtWell = p.willFinish
                        ? isAtOrPastEnd
                            ? 0
                            : Math.max(0.05, 1 - wellTime / p.disappearTime)
                        : 1.0;

                    const wellEl = document.getElementById(`well-${wellIdx}`);
                    if (wellEl) {
                        wellEl.style.backgroundColor = Model.getIodineColor(fracAtWell);
                        wellEl.classList.add("filled");
                        if (isAtOrPastEnd) {
                            wellEl.classList.add("endpoint");
                            state.endpointWellMarked = true;
                        }
                    }
                    state.filledWellCount++;
                }

                // 檢查結束條件：
                // 1) 會分解完畢的温度：必須同時滿足時間到達 且 畫面所有紫色澱粉已透過真實結合完成轉化！
                // 2) 不會消失的温度：到達 10.0 分鐘上限即結束。
                if (p.willFinish && state.simMinutes >= p.disappearTime) {
                    if (!molSim.hasRemainingStarch()) {
                        finishExperiment();
                    }
                } else if (!p.willFinish && state.simMinutes >= Model.MAX_TIME_MIN) {
                    finishExperiment();
                }
            }
        }

        const p = state.currentParams;
        const canCatalyze = state.phase === "running" && p && p.simTargetTime !== null;
        molSim.update(
            dtSec,
            simDeltaMin,
            canCatalyze,
            state.simMinutes,
            p ? p.simTargetTime : null
        );
        molSim.render();

        requestAnimationFrame(tick);
    }

    // 事件綁定
    dom.standardBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            startExperiment(Number(btn.dataset.temp));
        });
    });

    dom.speedBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            dom.speedBtns.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            state.speedMultiplier = Number(btn.dataset.speed);
            molSim.speedMultiplier = state.speedMultiplier;
        });
    });

    dom.btnPause.addEventListener("click", togglePause);
    dom.btnEqPause.addEventListener("click", togglePause);

    dom.btnEqSkip.addEventListener("click", () => {
        if (state.phase === "equilibrating") {
            state.isPaused = false;
            molSim.isPaused = false;
            dom.btnPause.textContent = "⏸ 暫停";
            dom.btnEqPause.textContent = "⏸ 暫停講解";
            beginReactionPhase();
        }
    });

    dom.btnTeacherUnlock.addEventListener("click", () => {
        unlockFreeMode("🔓 自由調温模式已解鎖（可測試 0–100 °C 任意整數温度）：");
    });

    dom.tempSlider.addEventListener("input", (e) => {
        dom.sliderVal.textContent = e.target.value;
    });

    dom.btnRunCustom.addEventListener("click", () => {
        startExperiment(Number(dom.tempSlider.value));
    });

    dom.btnResetAll.addEventListener("click", () => {
        state.phase = "idle";
        state.isPaused = false;
        state.records.clear();
        state.currentParams = null;
        dom.btnPause.disabled = true;
        dom.btnPause.textContent = "⏸ 暫停";
        dom.equilibrationOverlay.classList.add("hidden");
        dom.resultBanner.classList.add("hidden");
        dom.bathTempDisplay.textContent = "-- °C";
        dom.timerDisplay.innerHTML = `0.0 <small>分鐘</small>`;
        dom.standardBtns.forEach((b) => b.classList.remove("active", "completed"));
        setPhaseBadge("idle", "請選擇温度開始實驗");
        resetSpottingTile();
        molSim.initIdleScene();
        updateMicroStats();
        updateProgress();
        renderDataTable();
        updateChart(null);
    });

    initSpottingTile();
    chart.render();
    requestAnimationFrame(tick);
})();
