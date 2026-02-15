"use strict";

/* ===================================================================
   RPSN (Daily) Calculator — Chrome Extension
   
   RPSN equation (EU directive / Czech law):
   
     Σ  C_k · (1+x)^(-t_k/365)  =  Σ  D_l · (1+x)^(-s_l/365)
   
   We have one drawdown (loan) at day 0, and repayments at given days.
   Solve for x using Newton-Raphson on:
   
     f(x) = loan - Σ repay_i · (1+x)^(-day_i / 365)
   
   =================================================================== */

/**
 * Compute RPSN given a loan amount and an array of repayments.
 * @param {number}   loan      - Amount drawn down at day 0.
 * @param {{amount: number, day: number}[]} repayments
 * @returns {number|null}      - RPSN as a decimal (e.g. 0.15 = 15 %), or null if not found.
 */
function computeRPSN(loan, repayments) {
    const MAX_ITER = 500;
    const TOL = 1e-10;

    // f(x) = loan - Σ amount_i * (1+x)^(-day_i/365)
    function f(x) {
        let sum = 0;
        for (const r of repayments) {
            sum += r.amount * Math.pow(1 + x, -r.day / 365);
        }
        return loan - sum;
    }

    // f'(x) = Σ amount_i * (day_i/365) * (1+x)^(-day_i/365 - 1)
    function fPrime(x) {
        let sum = 0;
        for (const r of repayments) {
            const exp = -r.day / 365;
            sum += r.amount * (-exp) * Math.pow(1 + x, exp - 1);
        }
        return sum;
    }

    // Initial guess: simple interest approximation
    const totalRepay = repayments.reduce((s, r) => s + r.amount, 0);
    const avgDay = repayments.reduce((s, r) => s + r.day * r.amount, 0) / totalRepay;
    let x = ((totalRepay / loan) - 1) * (365 / avgDay);

    if (!isFinite(x) || x <= -1) x = 0.1;

    for (let i = 0; i < MAX_ITER; i++) {
        const fx = f(x);
        const fpx = fPrime(x);

        if (Math.abs(fpx) < 1e-20) break;

        const step = fx / fpx;
        x -= step;

        // Keep x > -1 (otherwise (1+x) is non-positive)
        if (x <= -1) x = -0.999;

        if (Math.abs(step) < TOL) return x;
    }

    // Fallback: bisection between -0.99 and 100 (10 000 %)
    let lo = -0.99, hi = 100;

    // Verify bracketing (f should be negative at lo, positive at hi)
    if (f(lo) * f(hi) > 0) return null;

    for (let i = 0; i < 1000; i++) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);

        if (fm > 0) {
            hi = mid;
        } else {
            lo = mid;
        }

        if (hi - lo < TOL) return (lo + hi) / 2;
    }

    return null;
}

/* -------------------------------------------------------------------
   UI helpers
   ------------------------------------------------------------------- */

/** Show result in the given element */
function showResult(el, rpsn) {
    if (rpsn === null) {
        el.innerHTML = '<span class="rpsn-error">Could not compute RPSN. Check inputs.</span>';
        return;
    }
    const pct = (rpsn * 100).toFixed(4);
    el.innerHTML = `<span class="rpsn-value">RPSN: ${pct} %</span>`;
}

function showError(el, msg) {
    el.innerHTML = `<span class="rpsn-error">${msg}</span>`;
}

/* -------------------------------------------------------------------
   Tab switching
   ------------------------------------------------------------------- */

document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-content").forEach((s) => s.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
    });
});

/* -------------------------------------------------------------------
   Tab 1 — Single installment
   ------------------------------------------------------------------- */

document.getElementById("t1-calc").addEventListener("click", () => {
    const loan = parseFloat(document.getElementById("t1-loan").value);
    const repay = parseFloat(document.getElementById("t1-repay").value);
    const days = parseInt(document.getElementById("t1-days").value, 10);
    const resEl = document.getElementById("t1-result");

    if (!loan || loan <= 0) return showError(resEl, "Enter a valid loan amount.");
    if (!repay || repay <= 0) return showError(resEl, "Enter a valid repayment amount.");
    if (!days || days < 1) return showError(resEl, "Enter a valid number of days (≥ 1).");

    const rpsn = computeRPSN(loan, [{ amount: repay, day: days }]);
    showResult(resEl, rpsn);
});

/* -------------------------------------------------------------------
   Tab 2 — Three installments
   ------------------------------------------------------------------- */

document.getElementById("t3-calc").addEventListener("click", () => {
    const loan = parseFloat(document.getElementById("t3-loan").value);
    const resEl = document.getElementById("t3-result");

    if (!loan || loan <= 0) return showError(resEl, "Enter a valid loan amount.");

    const repayments = [];
    for (let i = 1; i <= 3; i++) {
        const amt = parseFloat(document.getElementById(`t3-amt${i}`).value);
        const day = parseInt(document.getElementById(`t3-day${i}`).value, 10);
        if (!amt || amt <= 0) return showError(resEl, `Repayment ${i}: enter a valid amount.`);
        if (!day || day < 1) return showError(resEl, `Repayment ${i}: enter a valid day (≥ 1).`);
        repayments.push({ amount: amt, day });
    }

    const rpsn = computeRPSN(loan, repayments);
    showResult(resEl, rpsn);
});

/* -------------------------------------------------------------------
   Tab 3 — Custom installments
   ------------------------------------------------------------------- */

let customCounter = 0;

function addCustomRow() {
    customCounter++;
    const id = customCounter;
    const div = document.createElement("div");
    div.className = "custom-row";
    div.dataset.id = id;
    div.innerHTML = `
        <label>Amount
            <input type="number" class="tc-amt" placeholder="Amount" min="0" step="any" />
        </label>
        <label>Day
            <input type="number" class="tc-day" placeholder="Day" min="1" step="1" />
        </label>
        <button class="btn-remove" title="Remove">&times;</button>
    `;
    div.querySelector(".btn-remove").addEventListener("click", () => div.remove());
    document.getElementById("tc-rows").appendChild(div);
}

// Start with one row
addCustomRow();

document.getElementById("tc-add").addEventListener("click", addCustomRow);

document.getElementById("tc-calc").addEventListener("click", () => {
    const loan = parseFloat(document.getElementById("tc-loan").value);
    const resEl = document.getElementById("tc-result");

    if (!loan || loan <= 0) return showError(resEl, "Enter a valid loan amount.");

    const rows = document.querySelectorAll("#tc-rows .custom-row");
    if (rows.length === 0) return showError(resEl, "Add at least one installment.");

    const repayments = [];
    let idx = 0;
    for (const row of rows) {
        idx++;
        const amt = parseFloat(row.querySelector(".tc-amt").value);
        const day = parseInt(row.querySelector(".tc-day").value, 10);
        if (!amt || amt <= 0) return showError(resEl, `Row ${idx}: enter a valid amount.`);
        if (!day || day < 1) return showError(resEl, `Row ${idx}: enter a valid day (≥ 1).`);
        repayments.push({ amount: amt, day });
    }

    const rpsn = computeRPSN(loan, repayments);
    showResult(resEl, rpsn);
});
