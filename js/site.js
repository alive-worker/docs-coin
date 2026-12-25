(function () {
  'use strict';

  // --- i18n: the /en/ tree shares this exact script with the zh-CN pages, so every
  // user-facing string it injects at runtime is looked up by language here. ---
  var IS_EN = location.pathname === '/en' || location.pathname.indexOf('/en/') === 0;
  var STR = IS_EN ? {
    prev: 'Previous', next: 'Next',
    recentHeading: 'Recent Articles', allHeading: 'All Articles', searchHeading: 'Search Results',
    viewAll: 'View all articles →', noMatch: 'No matching articles found', publishedOn: 'Published ',
    toDark: 'Switch to dark mode', toLight: 'Switch to light mode', backToTop: 'Back to top'
  } : {
    prev: '上一页', next: '下一页',
    recentHeading: '近期文章', allHeading: '全部文章', searchHeading: '搜索结果',
    viewAll: '查看全部文章 →', noMatch: '没有找到匹配的文章', publishedOn: '发布于 ',
    toDark: '切换到深色模式', toLight: '切换到浅色模式', backToTop: '回到顶部'
  };

  // Theme toggle: the <head> inline script already set data-theme before paint to
  // avoid a flash of the wrong theme; this just wires up the button and persists choices.
  var themeToggle = document.querySelector('.theme-toggle');
  if (themeToggle) {
    var refreshThemeLabel = function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      themeToggle.setAttribute('aria-pressed', String(isDark));
      themeToggle.setAttribute('aria-label', isDark ? STR.toLight : STR.toDark);
    };
    refreshThemeLabel();
    themeToggle.addEventListener('click', function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) { document.documentElement.removeAttribute('data-theme'); }
      else { document.documentElement.setAttribute('data-theme', 'dark'); }
      try { localStorage.setItem('theme', isDark ? 'light' : 'dark'); } catch (e) {}
      refreshThemeLabel();
    });
  }

  // Measure the real rendered height of header + search bar and publish it as a CSS var,
  // so sticky offsets below never drift from a hardcoded guess (avoids a sub-pixel gap
  // where scrolled content could peek through between the sticky layers).
  function syncStickyOffset() {
    var header = document.querySelector('.site-header');
    var bar = document.querySelector('.search-bar');
    if (!header) return;
    var headerHeight = header.getBoundingClientRect().height;
    var barHeight = bar ? bar.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--header-offset', Math.ceil(headerHeight) + 'px');
    document.documentElement.style.setProperty('--sticky-offset', Math.ceil(headerHeight + barHeight) + 'px');
  }
  syncStickyOffset();
  window.addEventListener('resize', syncStickyOffset);
  var siteHeader = document.querySelector('.site-header');
  if (siteHeader) {
    var markHeaderStuck = function() {
      siteHeader.classList.toggle('is-stuck', window.scrollY > 4);
    };
    markHeaderStuck();
    window.addEventListener('scroll', markHeaderStuck, { passive: true });
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncStickyOffset);
  }

  // Count-up animation for the hero stat numbers (篇文章/个主题) — skips the
  // ∞ symbol (not a finite number to count to; it gets a CSS glow instead).
  // Respects prefers-reduced-motion by just skipping straight to the final value.
  var heroStatNums = Array.prototype.slice.call(document.querySelectorAll('.hero-stat-num'));
  if (heroStatNums.length) {
    var reduceMotionStats = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heroStatNums.forEach(function (el) {
      if (el.closest && el.closest('.lede')) return;
      var target = parseInt(el.textContent, 10);
      if (isNaN(target)) return; // the ∞ entity
      if (reduceMotionStats) return;
      var duration = 900;
      var start = null;
      function step(ts) {
        if (start === null) start = ts;
        var progress = Math.min((ts - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(eased * target);
        if (progress < 1) requestAnimationFrame(step);
        else el.textContent = target;
      }
      requestAnimationFrame(step);
    });
  }

  // Reusable client-side paginator: shows `pageSize` items per page and builds controls in
  // `pager`. setItems() lets a filter (search/topic) hand in a different subset later —
  // pagination re-applies to whatever set is current, always at the same page size, instead
  // of a filtered view falling back to one long unpaginated scroll.
  function paginate(anchor, initialItems, pageSize, pager) {
    var items = initialItems;
    var current = 1;

    function make(label, onClick) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', onClick);
      return button;
    }

    function toTop() {
      var y = anchor.getBoundingClientRect().top + window.pageYOffset - 84;
      window.scrollTo({ top: y < 0 ? 0 : y, behavior: 'smooth' });
    }

    function render() {
      var pageCount = Math.max(1, Math.ceil(items.length / pageSize));
      if (current > pageCount) current = pageCount;
      items.forEach(function (el, i) {
        el.style.display = (Math.floor(i / pageSize) + 1 === current) ? '' : 'none';
      });
      if (!pager) return;
      pager.innerHTML = '';
      if (pageCount <= 1) { pager.style.display = 'none'; return; }
      pager.style.display = '';

      var prev = make(STR.prev, function () {
        if (current > 1) {
          current--;
          render();
          toTop();
        }
      });
      prev.disabled = current === 1;
      pager.appendChild(prev);

      for (var p = 1; p <= pageCount; p++) {
        (function (page) {
          var button = make(String(page), function () {
            if (current !== page) {
              current = page;
              render();
              toTop();
            }
          });
          if (page === current) button.setAttribute('aria-current', 'true');
          pager.appendChild(button);
        })(p);
      }

      var next = make(STR.next, function () {
        if (current < pageCount) {
          current++;
          render();
          toTop();
        }
      });
      next.disabled = current === pageCount;
      pager.appendChild(next);
    }

    function setItems(newItems) {
      items = newItems;
      current = 1;
      render();
    }

    render();
    return { render: render, setItems: setItems };
  }

  // Publish dates keyed by article URL — single source for the sidebar time labels.
  var DATES = {
    '/en/research/protocol/modular-lending-curator-vault-timelock-reallocate-bad-debt-verification-guide.html': '2026-12-25 10:36:44',
    '/research/protocol/modular-lending-curator-vault-timelock-reallocate-bad-debt-verification-guide.html': '2026-12-25 10:36:44',
    '/en/research/basics/bitcoin-spot-etf-inflows-cme-basis-carry-net-demand-verification-guide.html': '2026-12-23 10:36:43',
    '/research/basics/bitcoin-spot-etf-inflows-cme-basis-carry-net-demand-verification-guide.html': '2026-12-23 10:36:43',
    '/en/research/governance/crosschain-token-mint-cap-rate-limit-governance-verification-guide.html': '2026-12-22 11:35:25',
    '/research/governance/crosschain-token-mint-cap-rate-limit-governance-verification-guide.html': '2026-12-22 11:35:25',
    '/en/research/market/bonding-curve-launchpad-sniper-bundle-graduation-liquidity-verification-guide.html': '2026-12-21 13:59:07',
    '/research/market/bonding-curve-launchpad-sniper-bundle-graduation-liquidity-verification-guide.html': '2026-12-21 13:59:07',
    '/en/research/protocol/eip-4844-blob-fee-market-l2-sequencer-margin-verification-guide.html': '2026-12-21 10:27:31',
    '/research/protocol/eip-4844-blob-fee-market-l2-sequencer-margin-verification-guide.html': '2026-12-21 10:27:31',
    '/en/research/basics/onchain-smart-money-whale-copy-trading-survivorship-bias-verification-guide.html': '2026-12-18 12:23:59',
    '/research/basics/onchain-smart-money-whale-copy-trading-survivorship-bias-verification-guide.html': '2026-12-18 12:23:59',
    '/en/research/governance/token-buyback-burn-vs-unlock-emission-net-dilution-verification-guide.html': '2026-12-18 10:59:19',
    '/research/governance/token-buyback-burn-vs-unlock-emission-net-dilution-verification-guide.html': '2026-12-18 10:59:19',
    '/en/research/market/pendle-pt-yt-implied-apy-points-breakeven-decay-verification-guide.html': '2026-12-17 10:11:21',
    '/research/market/pendle-pt-yt-implied-apy-points-breakeven-decay-verification-guide.html': '2026-12-17 10:11:21',
    '/en/research/protocol/uniswap-v4-hooks-permission-bitmask-return-delta-rug-verification-guide.html': '2026-12-15 13:45:50',
    '/research/protocol/uniswap-v4-hooks-permission-bitmask-return-delta-rug-verification-guide.html': '2026-12-15 13:45:50',
    '/en/research/basics/defi-tvl-double-counting-recursive-looping-lrt-verification-guide.html': '2026-12-15 10:31:08',
    '/research/basics/defi-tvl-double-counting-recursive-looping-lrt-verification-guide.html': '2026-12-15 10:31:08',
    '/en/research/governance/rollup-security-council-stage-upgrade-exit-window-verification-guide.html': '2026-12-14 14:21:04',
    '/research/governance/rollup-security-council-stage-upgrade-exit-window-verification-guide.html': '2026-12-14 14:21:04',
    '/en/research/market/delta-neutral-synthetic-dollar-negative-funding-reserve-burn-verification-guide.html': '2026-12-14 10:36:51',
    '/research/market/delta-neutral-synthetic-dollar-negative-funding-reserve-burn-verification-guide.html': '2026-12-14 10:36:51',
    '/en/research/protocol/read-only-reentrancy-cross-protocol-lp-oracle-verification-guide.html': '2026-12-11 16:36:16',
    '/research/protocol/read-only-reentrancy-cross-protocol-lp-oracle-verification-guide.html': '2026-12-11 16:36:16',
    '/en/research/basics/onchain-active-addresses-tps-sybil-reverted-spam-verification-guide.html': '2026-12-11 11:38:50',
    '/research/basics/onchain-active-addresses-tps-sybil-reverted-spam-verification-guide.html': '2026-12-11 11:38:50',
    '/en/research/governance/dao-treasury-rfv-governance-takeover-quorum-cost-verification-guide.html': '2026-12-10 10:43:36',
    '/research/governance/dao-treasury-rfv-governance-takeover-quorum-cost-verification-guide.html': '2026-12-10 10:43:36',
    '/en/research/market/amm-lvr-jit-liquidity-passive-lp-markout-verification-guide.html': '2026-12-09 15:09:48',
    '/research/market/amm-lvr-jit-liquidity-passive-lp-markout-verification-guide.html': '2026-12-09 15:09:48',
    '/en/research/basics/defi-protocol-fees-revenue-token-incentives-earnings-verification-guide.html': '2026-12-09 11:47:12',
    '/research/basics/defi-protocol-fees-revenue-token-incentives-earnings-verification-guide.html': '2026-12-09 11:47:12',
    '/en/research/governance/safe-multisig-module-fallback-guard-bypass-verification-guide.html': '2026-12-08 10:55:18',
    '/research/governance/safe-multisig-module-fallback-guard-bypass-verification-guide.html': '2026-12-08 10:55:18',
    '/en/research/protocol/permit2-eip2612-signature-phishing-nonce-revocation-verification-guide.html': '2026-12-05 19:06:45',
    '/research/protocol/permit2-eip2612-signature-phishing-nonce-revocation-verification-guide.html': '2026-12-05 19:06:45',
    '/en/research/basics/token-circulating-supply-fdv-vesting-escrow-verification-guide.html': '2026-12-03 16:03:13',
    '/research/basics/token-circulating-supply-fdv-vesting-escrow-verification-guide.html': '2026-12-03 16:03:13',
    '/en/research/governance/stablecoin-blacklist-freeze-proxy-governance-verification-guide.html': '2026-12-01 21:17:35',
    '/research/governance/stablecoin-blacklist-freeze-proxy-governance-verification-guide.html': '2026-12-01 21:17:35',
    '/en/research/market/lending-bad-debt-liquidation-incentive-auction-cascade-verification-guide.html': '2026-11-27 23:04:00',
    '/research/market/lending-bad-debt-liquidation-incentive-auction-cascade-verification-guide.html': '2026-11-27 23:04:00',
    '/en/research/protocol/eip-7702-eoa-delegation-storage-collision-revocation-verification-guide.html': '2026-11-25 09:58:51',
    '/research/protocol/eip-7702-eoa-delegation-storage-collision-revocation-verification-guide.html': '2026-11-25 09:58:51',
    '/en/research/basics/proof-of-reserves-merkle-liability-snapshot-verification-guide.html': '2026-11-22 14:06:47',
    '/research/basics/proof-of-reserves-merkle-liability-snapshot-verification-guide.html': '2026-11-22 14:06:47',
    '/en/research/protocol/eip-1153-transient-storage-reentrancy-leak-verification-guide.html': '2026-11-20 14:02:07',
    '/research/protocol/eip-1153-transient-storage-reentrancy-leak-verification-guide.html': '2026-11-20 14:02:07',
    '/en/research/governance/dao-proposer-threshold-drop-cancel-verification-guide.html': '2026-11-20 09:39:18',
    '/research/governance/dao-proposer-threshold-drop-cancel-verification-guide.html': '2026-11-20 09:39:18',
    '/en/research/market/uniswap-v3-swap-step-target-price-fee-verification-guide.html': '2026-11-19 14:52:57',
    '/research/market/uniswap-v3-swap-step-target-price-fee-verification-guide.html': '2026-11-19 14:52:57',
    '/en/research/market/uniswap-v3-amount-delta-rounding-pool-favor-verification-guide.html': '2026-11-19 10:14:57',
    '/research/market/uniswap-v3-amount-delta-rounding-pool-favor-verification-guide.html': '2026-11-19 10:14:57',
    '/en/research/market/uniswap-v3-cross-tick-liquidity-net-verification-guide.html': '2026-11-18 09:24:40',
    '/research/market/uniswap-v3-cross-tick-liquidity-net-verification-guide.html': '2026-11-18 09:24:40',
    '/en/research/market/uniswap-v3-exact-output-fee-on-top-verification-guide.html': '2026-11-16 10:48:05',
    '/research/market/uniswap-v3-exact-output-fee-on-top-verification-guide.html': '2026-11-16 10:48:05',
    '/en/research/market/uniswap-v3-max-liquidity-per-tick-verification-guide.html': '2026-11-13 10:48:58',
    '/research/market/uniswap-v3-max-liquidity-per-tick-verification-guide.html': '2026-11-13 10:48:58',
    '/en/research/market/uniswap-v3-fee-growth-outside-flip-verification-guide.html': '2026-11-12 13:55:20',
    '/research/market/uniswap-v3-fee-growth-outside-flip-verification-guide.html': '2026-11-12 13:55:20',
    '/en/research/market/uniswap-v3-tick-bitmap-next-initialized-verification-guide.html': '2026-11-12 10:42:59',
    '/research/market/uniswap-v3-tick-bitmap-next-initialized-verification-guide.html': '2026-11-12 10:42:59',
    '/en/research/market/uniswap-v3-flash-repay-vs-fee-verification-guide.html': '2026-11-11 15:20:13',
    '/research/market/uniswap-v3-flash-repay-vs-fee-verification-guide.html': '2026-11-11 15:20:13',
    '/en/research/market/uniswap-v3-exact-input-fee-before-curve-verification-guide.html': '2026-11-09 15:16:33',
    '/research/market/uniswap-v3-exact-input-fee-before-curve-verification-guide.html': '2026-11-09 15:16:33',
    '/en/research/market/uniswap-v3-oracle-cardinality-vs-lookback-verification-guide.html': '2026-11-09 09:56:02',
    '/research/market/uniswap-v3-oracle-cardinality-vs-lookback-verification-guide.html': '2026-11-09 09:56:02',
    '/en/research/market/uniswap-v3-fee-growth-vs-tokens-owed-verification-guide.html': '2026-11-06 09:36:16',
    '/research/market/uniswap-v3-fee-growth-vs-tokens-owed-verification-guide.html': '2026-11-06 09:36:16',
    '/en/research/market/uniswap-v3-liquidity-gross-vs-active-liquidity-verification-guide.html': '2026-11-05 10:57:41',
    '/research/market/uniswap-v3-liquidity-gross-vs-active-liquidity-verification-guide.html': '2026-11-05 10:57:41',
    '/en/research/market/uniswap-v3-tick-spacing-vs-min-tick-verification-guide.html': '2026-11-04 10:28:49',
    '/research/market/uniswap-v3-tick-spacing-vs-min-tick-verification-guide.html': '2026-11-04 10:28:49',
    '/en/research/market/uniswap-v3-twap-tick-vs-price-average-verification-guide.html': '2026-11-03 14:51:00',
    '/research/market/uniswap-v3-twap-tick-vs-price-average-verification-guide.html': '2026-11-03 14:51:00',
    '/en/research/market/uniswap-v3-fee-tier-vs-lp-fee-verification-guide.html': '2026-11-02 10:01:00',
    '/research/market/uniswap-v3-fee-tier-vs-lp-fee-verification-guide.html': '2026-11-02 10:01:00',
    '/en/research/market/uniswap-v3-position-liquidity-vs-token-amount-verification-guide.html': '2026-10-30 17:47:00',
    '/research/market/uniswap-v3-position-liquidity-vs-token-amount-verification-guide.html': '2026-10-30 17:47:00',
    '/en/research/market/uniswap-v3-sqrt-price-vs-tick-verification-guide.html': '2026-10-28 15:36:00',
    '/research/market/uniswap-v3-sqrt-price-vs-tick-verification-guide.html': '2026-10-28 15:36:00',
    '/en/research/market/lending-health-factor-vs-price-drop-verification-guide.html': '2026-10-26 16:34:00',
    '/research/market/lending-health-factor-vs-price-drop-verification-guide.html': '2026-10-26 16:34:00',
    '/en/research/protocol/eip1559-max-fee-vs-effective-gas-price-verification-guide.html': '2026-10-23 16:05:00',
    '/research/protocol/eip1559-max-fee-vs-effective-gas-price-verification-guide.html': '2026-10-23 16:05:00',
    '/en/research/market/amm-spot-vs-execution-price-verification-guide.html': '2026-10-23 11:38:00',
    '/research/market/amm-spot-vs-execution-price-verification-guide.html': '2026-10-23 11:38:00',
    '/en/research/protocol/oracle-heartbeat-vs-deviation-threshold-verification-guide.html': '2026-10-22 15:20:00',
    '/research/protocol/oracle-heartbeat-vs-deviation-threshold-verification-guide.html': '2026-10-22 15:20:00',
    '/en/research/market/perp-funding-interval-vs-annualized-rate-verification-guide.html': '2026-10-21 14:21:00',
    '/research/market/perp-funding-interval-vs-annualized-rate-verification-guide.html': '2026-10-21 14:21:00',
    '/en/research/market/lending-max-ltv-vs-liquidation-threshold-verification-guide.html': '2026-10-19 10:07:00',
    '/research/market/lending-max-ltv-vs-liquidation-threshold-verification-guide.html': '2026-10-19 10:07:00',
    '/en/research/protocol/oracle-feed-decimals-vs-token-decimals-verification-guide.html': '2026-10-15 15:07:00',
    '/research/protocol/oracle-feed-decimals-vs-token-decimals-verification-guide.html': '2026-10-15 15:07:00',
    '/en/research/protocol/l2-sequencer-grace-period-price-verification-guide.html': '2026-10-13 13:42:00',
    '/research/protocol/l2-sequencer-grace-period-price-verification-guide.html': '2026-10-13 13:42:00',
    '/en/research/market/perp-mark-vs-last-price-liquidation-verification-guide.html': '2026-10-09 14:04:00',
    '/research/market/perp-mark-vs-last-price-liquidation-verification-guide.html': '2026-10-09 14:04:00',
    '/en/research/protocol/l2-l1-data-fee-vs-wallet-gas-verification-guide.html': '2026-10-09 10:34:55',
    '/research/protocol/l2-l1-data-fee-vs-wallet-gas-verification-guide.html': '2026-10-09 10:34:55',
    '/en/research/protocol/l2-confirmed-vs-l1-finality-verification-guide.html': '2026-09-21 14:24:51',
    '/research/protocol/l2-confirmed-vs-l1-finality-verification-guide.html': '2026-09-21 14:24:51',
    '/en/research/market/lending-utilization-available-liquidity-apy-verification-guide.html': '2026-09-21 10:19:47',
    '/research/market/lending-utilization-available-liquidity-apy-verification-guide.html': '2026-09-21 10:19:47',
    '/en/research/protocol/lst-exit-queue-vs-secondary-liquidity-verification-guide.html': '2026-09-20 16:04:25',
    '/research/protocol/lst-exit-queue-vs-secondary-liquidity-verification-guide.html': '2026-09-20 16:04:25',
    '/en/research/basics/research-dashboard-clock-lag-verification-guide.html': '2026-09-20 13:08:04',
    '/research/basics/research-dashboard-clock-lag-verification-guide.html': '2026-09-20 13:08:04',
    '/en/research/protocol/ai-agent-onchain-verification.html': '2026-07-24 10:32:14',
    '/en/research/protocol/agent-to-agent-payment-verification.html': '2026-07-29 11:24:08',
    '/en/research/protocol/agent-service-marketplace-verification.html': '2026-07-30 09:47:22',
    '/en/research/protocol/agent-identity-credential-verification.html': '2026-07-31 10:52:19',
    '/en/research/protocol/defi-smart-contract-audit-checklist.html': '2026-08-12 14:30:00',
    '/en/research/market/token-unlock-sell-pressure-onchain-research.html': '2026-08-12 16:00:00',
    '/en/research/basics/exchange-fees-onramp-offramp-saving-guide.html': '2026-08-13 10:00:00',
    '/en/research/protocol/flashloan-attack-defense-defi-security.html': '2026-08-13 14:30:00',
    '/en/research/protocol/defi-token-approval-security-guide.html': '2026-08-14 11:00:00',
    '/en/research/basics/cex-kyc-withdrawal-limits-onramp-tutorial.html': '2026-08-15 11:00:00',
    '/en/research/basics/usdt-issuance-reserve-basics.html': '2026-08-15 15:30:00',
    '/en/research/protocol/ai-onchain-security-research-guide.html': '2026-08-16 10:24:37',
    '/en/research/basics/usdt-peg-mechanism-stablecoin-basics-guide.html': '2026-08-16 16:20:00',
    '/en/research/protocol/stablecoin-flow-report.html': '2026-08-23 13:34:00',
    '/research/protocol/ai-agent-onchain-verification.html': '2026-07-24 10:32:14',
    '/research/protocol/agent-to-agent-payment-verification.html': '2026-07-29 11:24:08',
    '/research/protocol/agent-service-marketplace-verification.html': '2026-07-30 09:47:22',
    '/research/protocol/agent-identity-credential-verification.html': '2026-07-31 10:52:19',
    '/research/protocol/defi-smart-contract-audit-checklist.html': '2026-08-12 14:30:00',
    '/research/market/token-unlock-sell-pressure-onchain-research.html': '2026-08-12 16:00:00',
    '/research/basics/exchange-fees-onramp-offramp-saving-guide.html': '2026-08-13 10:00:00',
    '/research/protocol/flashloan-attack-defense-defi-security.html': '2026-08-13 14:30:00',
    '/research/protocol/defi-token-approval-security-guide.html': '2026-08-14 11:00:00',
    '/research/basics/cex-kyc-withdrawal-limits-onramp-tutorial.html': '2026-08-15 11:00:00',
    '/research/basics/usdt-issuance-reserve-basics.html': '2026-08-15 15:30:00',
    '/research/protocol/ai-onchain-security-research-guide.html': '2026-08-16 10:24:37',
    '/research/basics/usdt-peg-mechanism-stablecoin-basics-guide.html': '2026-08-16 16:20:00',
    '/research/protocol/stablecoin-flow-report.html': '2026-08-23 13:34:00',
    '/research/market/token-transfer-tax-buy-sell-path-verification-guide.html': '2026-09-20 10:36:12',
    '/research/protocol/erc4626-vault-yield-donation-redemption-verification.html': '2026-09-16 15:15:11',
    '/research/governance/dao-proposal-quorum-threshold-verification-guide.html': '2026-09-11 15:20:15',
    '/research/basics/defi-market-cap-index-composition-verification-guide.html': '2026-09-11 09:52:41',
    '/research/market/dex-fee-revenue-concentration-verification-guide.html': '2026-09-10 17:24:19',
    '/research/basics/defi-protocol-mcap-tvl-ratio-verification-guide.html': '2026-09-10 14:08:30',
    '/research/governance/stablecoin-peg-deviation-daily-close-verification-guide.html': '2026-09-10 09:51:02',
    '/research/market/btc-spot-vs-perpetual-trading-volume-verification-guide.html': '2026-09-09 19:00:05',
    '/research/market/bitcoin-historical-implied-volatility-verification-guide.html': '2026-09-09 12:37:20',
    '/research/basics/nft-floor-price-market-cap-verification-guide.html': '2026-09-09 09:31:33',
    '/research/governance/defi-hack-fund-recovery-rate-verification-guide.html': '2026-09-08 18:43:42',
    '/research/market/defi-apy-base-reward-composition-verification-guide.html': '2026-09-08 14:05:35',
    '/research/basics/stablecoin-market-cap-dominance-verification-guide.html': '2026-09-08 09:17:58',
    '/research/market/cross-exchange-perpetual-funding-rate-divergence-verification-guide.html': '2026-09-07 15:25:23',
    '/research/governance/dao-voter-count-voting-power-verification-guide.html': '2026-09-05 14:20:32',
    '/research/basics/crypto-fear-greed-index-methodology-verification-guide.html': '2026-09-04 16:42:06',
    '/research/market/btc-options-put-call-ratio-verification-guide.html': '2026-09-04 13:49:22',
    '/research/basics/usdc-usdt-trading-pair-spread-verification-guide.html': '2026-09-04 11:47:32',
    '/research/governance/chain-tvl-concentration-verification-guide.html': '2026-09-03 13:53:43',
    '/research/governance/exchange-trust-score-reported-volume-verification-guide.html': '2026-09-03 09:47:54',
    '/research/market/perpetual-margin-tier-threshold-verification-guide.html': '2026-09-02 16:47:58',
    '/research/basics/exchange-soc2-audit-scope-verification-guide.html': '2026-09-02 14:10:58',
    '/research/protocol/oracle-median-aggregation-manipulation-verification-guide.html': '2026-09-02 10:21:07',
    '/research/governance/multisig-signer-key-concentration-verification-guide.html': '2026-09-01 19:51:45',
    '/research/market/isolated-cross-margin-contagion-risk-verification-guide.html': '2026-09-01 13:48:12',
    '/research/basics/exchange-withdrawal-fee-onchain-gas-markup-verification-guide.html': '2026-09-01 10:31:15',
    '/research/protocol/cross-chain-message-replay-attack-verification-guide.html': '2026-08-31 13:57:50',
    '/research/protocol/rollup-sequencer-mev-extraction-transparency-verification-guide.html': '2026-08-31 09:48:56',
    '/research/governance/airdrop-snapshot-block-selection-manipulation-verification-guide.html': '2026-08-30 16:07:42',
    '/research/market/cross-exchange-arbitrage-execution-slippage-verification-guide.html': '2026-08-30 13:05:09',
    '/research/protocol/bridge-validator-slashing-enforcement-verification-guide.html': '2026-08-29 13:49:08',
    '/research/basics/exchange-internal-access-control-verification-guide.html': '2026-08-29 11:11:35',
    '/research/governance/dao-emergency-proposal-timelock-bypass-verification-guide.html': '2026-08-28 16:46:50',
    '/research/protocol/oracle-circuit-breaker-price-deviation-verification-guide.html': '2026-08-28 13:54:43',
    '/research/market/exchange-insurance-fund-coverage-verification-guide.html': '2026-08-28 11:12:48',
    '/research/basics/exchange-asset-rehypothecation-risk-guide.html': '2026-08-27 15:50:00',
    '/research/governance/dao-treasury-diversification-approval-guide.html': '2026-08-27 13:46:00',
    '/research/protocol/rollup-forced-exit-sequencer-censorship-guide.html': '2026-08-27 10:36:00',
    '/research/market/spot-futures-basis-trade-risk-guide.html': '2026-08-26 13:55:00',
    '/research/basics/exchange-withdrawal-whitelist-cooldown-verification-guide.html': '2026-08-26 09:56:00',
    '/research/governance/bridge-wrapped-asset-reserve-proof-frequency-verification-guide.html': '2026-08-25 18:01:00',
    '/research/protocol/upgradeable-contract-proxy-admin-key-verification-guide.html': '2026-08-25 15:37:00',
    '/research/governance/governance-vote-snapshot-manipulation-verification-guide.html': '2026-08-25 13:11:00',
    '/research/market/staking-apy-net-yield-verification-guide.html': '2026-08-25 10:41:00',
    '/research/basics/virtual-card-fx-spread-hidden-fee-verification-guide.html': '2026-08-24 17:41:00',
    '/research/market/open-interest-concentration-verification-guide.html': '2026-08-24 15:03:00',
    '/research/governance/dao-grant-milestone-release-verification-guide.html': '2026-08-24 13:32:00',
    '/research/market/orderbook-depth-verification-guide.html': '2026-08-23 15:59:00',
    '/research/protocol/crosschain-swap-destination-sandwich-attack-guide.html': '2026-08-23 11:07:00',
    '/research/governance/bridge-guardian-set-threshold-change-verification-guide.html': '2026-08-22 19:19:00',
    '/research/governance/snapshot-offchain-vote-execution-verification-guide.html': '2026-08-22 16:29:00',
    '/research/basics/offshore-crypto-exchange-compliance-verification-guide.html': '2026-08-22 16:11:00',
    '/research/market/otc-fiat-offramp-counterparty-verification-guide.html': '2026-08-22 16:11:00',
    '/research/governance/dao-treasury-multisig-timelock-verification-guide.html': '2026-08-21 15:47:00',
    '/research/protocol/crosschain-swap-quote-staleness-verification-guide.html': '2026-08-21 13:37:00',
    '/research/protocol/crosschain-swap-mev-frontrun-verification-guide.html': '2026-08-21 11:50:00',
    '/research/market/perpetual-funding-manipulation-verification.html': '2026-08-21 10:02:00',
    '/research/governance/rwa-redemption-legal-claim-verification.html': '2026-08-20 16:38:00',
    '/research/protocol/agent-downtime-failure-liability-verification.html': '2026-08-20 13:38:00',
    '/research/protocol/longtail-token-swap-liquidity-risk-guide.html': '2026-08-20 10:08:00',
    '/research/protocol/crosschain-swap-fee-optimization-guide.html': '2026-08-19 17:32:00',
'/en/research/market/token-transfer-tax-buy-sell-path-verification-guide.html': '2026-09-20 10:36:12',
    '/en/research/protocol/erc4626-vault-yield-donation-redemption-verification.html': '2026-09-16 15:15:11',
'/en/research/governance/dao-proposal-quorum-threshold-verification-guide.html': '2026-09-11 15:20:15',
'/en/research/basics/defi-market-cap-index-composition-verification-guide.html': '2026-09-11 09:52:41',
'/en/research/market/dex-fee-revenue-concentration-verification-guide.html': '2026-09-10 17:24:19',
'/en/research/basics/defi-protocol-mcap-tvl-ratio-verification-guide.html': '2026-09-10 14:08:30',
'/en/research/governance/stablecoin-peg-deviation-daily-close-verification-guide.html': '2026-09-10 09:51:02',
'/en/research/market/btc-spot-vs-perpetual-trading-volume-verification-guide.html': '2026-09-09 19:00:05',
'/en/research/market/bitcoin-historical-implied-volatility-verification-guide.html': '2026-09-09 12:37:20',
'/en/research/basics/nft-floor-price-market-cap-verification-guide.html': '2026-09-09 09:31:33',
'/en/research/governance/defi-hack-fund-recovery-rate-verification-guide.html': '2026-09-08 18:43:42',
'/en/research/market/defi-apy-base-reward-composition-verification-guide.html': '2026-09-08 14:05:35',
'/en/research/basics/stablecoin-market-cap-dominance-verification-guide.html': '2026-09-08 09:17:58',
'/en/research/market/cross-exchange-perpetual-funding-rate-divergence-verification-guide.html': '2026-09-07 15:25:23',
'/en/research/governance/dao-voter-count-voting-power-verification-guide.html': '2026-09-05 14:20:32',
'/en/research/basics/crypto-fear-greed-index-methodology-verification-guide.html': '2026-09-04 16:42:06',
'/en/research/market/btc-options-put-call-ratio-verification-guide.html': '2026-09-04 13:49:22',
'/en/research/basics/usdc-usdt-trading-pair-spread-verification-guide.html': '2026-09-04 11:47:32',
'/en/research/governance/chain-tvl-concentration-verification-guide.html': '2026-09-03 13:53:43',
'/en/research/governance/exchange-trust-score-reported-volume-verification-guide.html': '2026-09-03 09:47:54',
'/en/research/market/perpetual-margin-tier-threshold-verification-guide.html': '2026-09-02 16:47:58',
'/en/research/basics/exchange-soc2-audit-scope-verification-guide.html': '2026-09-02 14:10:58',
'/en/research/protocol/oracle-median-aggregation-manipulation-verification-guide.html': '2026-09-02 10:21:07',
'/en/research/governance/multisig-signer-key-concentration-verification-guide.html': '2026-09-01 19:51:45',
'/en/research/market/isolated-cross-margin-contagion-risk-verification-guide.html': '2026-09-01 13:48:12',
'/en/research/basics/exchange-withdrawal-fee-onchain-gas-markup-verification-guide.html': '2026-09-01 10:31:15',
'/en/research/protocol/cross-chain-message-replay-attack-verification-guide.html': '2026-08-31 13:57:50',
'/en/research/protocol/rollup-sequencer-mev-extraction-transparency-verification-guide.html': '2026-08-31 09:48:56',
'/en/research/governance/airdrop-snapshot-block-selection-manipulation-verification-guide.html': '2026-08-30 16:07:42',
'/en/research/market/cross-exchange-arbitrage-execution-slippage-verification-guide.html': '2026-08-30 13:05:09',
'/en/research/protocol/bridge-validator-slashing-enforcement-verification-guide.html': '2026-08-29 13:49:08',
'/en/research/basics/exchange-internal-access-control-verification-guide.html': '2026-08-29 11:11:35',
'/en/research/governance/dao-emergency-proposal-timelock-bypass-verification-guide.html': '2026-08-28 16:46:50',
'/en/research/protocol/oracle-circuit-breaker-price-deviation-verification-guide.html': '2026-08-28 13:54:43',
'/en/research/market/exchange-insurance-fund-coverage-verification-guide.html': '2026-08-28 11:12:48',
'/en/research/basics/exchange-asset-rehypothecation-risk-guide.html': '2026-08-27 15:50:00',
'/en/research/governance/dao-treasury-diversification-approval-guide.html': '2026-08-27 13:46:00',
'/en/research/protocol/rollup-forced-exit-sequencer-censorship-guide.html': '2026-08-27 10:36:00',
'/en/research/market/spot-futures-basis-trade-risk-guide.html': '2026-08-26 13:55:00',
'/en/research/basics/exchange-withdrawal-whitelist-cooldown-verification-guide.html': '2026-08-26 09:56:00',
'/en/research/governance/bridge-wrapped-asset-reserve-proof-frequency-verification-guide.html': '2026-08-25 18:01:00',
'/en/research/protocol/upgradeable-contract-proxy-admin-key-verification-guide.html': '2026-08-25 15:37:00',
'/en/research/governance/governance-vote-snapshot-manipulation-verification-guide.html': '2026-08-25 13:11:00',
'/en/research/market/staking-apy-net-yield-verification-guide.html': '2026-08-25 10:41:00',
'/en/research/basics/virtual-card-fx-spread-hidden-fee-verification-guide.html': '2026-08-24 17:41:00',
'/en/research/market/open-interest-concentration-verification-guide.html': '2026-08-24 15:03:00',
'/en/research/governance/dao-grant-milestone-release-verification-guide.html': '2026-08-24 13:32:00',
'/en/research/market/orderbook-depth-verification-guide.html': '2026-08-23 15:59:00',
'/en/research/protocol/crosschain-swap-destination-sandwich-attack-guide.html': '2026-08-23 11:07:00',
    '/en/research/governance/bridge-guardian-set-threshold-change-verification-guide.html': '2026-08-22 19:19:00',
    '/en/research/governance/snapshot-offchain-vote-execution-verification-guide.html': '2026-08-22 16:29:00',
    '/en/research/basics/offshore-crypto-exchange-compliance-verification-guide.html': '2026-08-22 16:11:00',
    '/en/research/market/otc-fiat-offramp-counterparty-verification-guide.html': '2026-08-22 16:11:00',
    '/en/research/governance/dao-treasury-multisig-timelock-verification-guide.html': '2026-08-21 15:47:00',
'/en/research/protocol/crosschain-swap-quote-staleness-verification-guide.html': '2026-08-21 13:37:00',
'/en/research/protocol/crosschain-swap-mev-frontrun-verification-guide.html': '2026-08-21 11:50:00',
    '/en/research/market/perpetual-funding-manipulation-verification.html': '2026-08-21 10:02:00',
'/en/research/governance/rwa-redemption-legal-claim-verification.html': '2026-08-20 16:38:00',
'/en/research/protocol/agent-downtime-failure-liability-verification.html': '2026-08-20 13:38:00',
'/en/research/protocol/longtail-token-swap-liquidity-risk-guide.html': '2026-08-20 10:08:00',
    '/en/research/protocol/crosschain-swap-fee-optimization-guide.html': '2026-08-19 17:32:00',
    '/research/protocol/crosschain-swap-stuck-recovery-guide.html': '2026-08-19 14:00:00',
    '/en/research/protocol/crosschain-swap-stuck-recovery-guide.html': '2026-08-19 14:00:00',
    '/research/basics/virtual-card-subscription-renewal-verification-guide.html': '2026-08-19 09:00:00',
    '/en/research/basics/virtual-card-subscription-renewal-verification-guide.html': '2026-08-19 09:00:00',
    '/research/basics/stablecoin-virtual-card-topup-verification-guide.html': '2026-08-18 18:00:00',
    '/en/research/basics/stablecoin-virtual-card-topup-verification-guide.html': '2026-08-18 18:00:00',
    '/research/protocol/crosschain-swap-dry-run-verification-guide.html': '2026-08-18 14:00:00',
    '/en/research/protocol/crosschain-swap-dry-run-verification-guide.html': '2026-08-18 14:00:00',
    '/research/protocol/cross-chain-swap-slippage-fee-verification-guide.html': '2026-08-18 10:00:00',
    '/en/research/protocol/cross-chain-swap-slippage-fee-verification-guide.html': '2026-08-18 10:00:00',
    '/research/protocol/agent-usage-billing-verification.html': '2026-08-17 15:00:00',
    '/en/research/protocol/agent-usage-billing-verification.html': '2026-08-17 15:00:00',
    '/research/basics/crypto-onramp-offramp-beginner-tutorial.html': '2026-08-17 10:30:00',
    '/en/research/basics/crypto-onramp-offramp-beginner-tutorial.html': '2026-08-17 10:30:00',
    '/research/basics/usdt-reserve-transparency-onramp-defi-security-guide.html': '2026-08-11 14:40:00',
    '/research/protocol/usdt-crosschain-transfer-security-recovery-guide.html': '2026-08-11 12:00:00',
  '/research/basics/usdt-beginner-onramp-defi-security-guide.html': '2026-08-10 11:00:00',
    '/research/protocol/data-availability-layer-verification.html': '2026-08-07 16:40:00',
    '/research/protocol/cross-chain-messaging-protocol-verification.html': '2026-08-07 14:30:00',
    '/research/protocol/restaking-avs-slashing-risk.html': '2026-08-07 10:17:24',
    '/research/protocol/depin-compute-network-verification.html': '2026-08-06 15:21:30',
    '/research/protocol/account-abstraction-wallet-security.html': '2026-08-06 10:51:44',
    '/research/market/intent-centric-solver-verification.html': '2026-08-05 17:20:11',
    '/research/protocol/onchain-forensics.html': '2026-08-05 11:08:20',
    '/research/protocol/agent-audit-log-integrity-verification.html': '2026-08-04 10:24:07',
    '/research/protocol/agent-strategy-execution-verification.html': '2026-08-03 11:18:42',
'/en/research/basics/usdt-reserve-transparency-onramp-defi-security-guide.html': '2026-08-11 14:40:00',
    '/en/research/protocol/usdt-crosschain-transfer-security-recovery-guide.html': '2026-08-11 12:00:00',
    '/en/research/basics/usdt-beginner-onramp-defi-security-guide.html': '2026-08-10 11:00:00',
'/en/research/protocol/data-availability-layer-verification.html': '2026-08-07 16:40:00',
'/en/research/protocol/cross-chain-messaging-protocol-verification.html': '2026-08-07 14:30:00',
'/en/research/protocol/restaking-avs-slashing-risk.html': '2026-08-07 10:17:24',
    '/en/research/protocol/depin-compute-network-verification.html': '2026-08-06 15:21:30',
    '/en/research/protocol/account-abstraction-wallet-security.html': '2026-08-06 10:51:44',
    '/en/research/market/intent-centric-solver-verification.html': '2026-08-05 17:20:11',
    '/en/research/protocol/onchain-forensics.html': '2026-08-05 11:08:20',
    '/en/research/protocol/agent-audit-log-integrity-verification.html': '2026-08-04 10:24:07',
    '/en/research/protocol/agent-strategy-execution-verification.html': '2026-08-03 11:18:42',
    '/research/protocol/zkml-onchain-model-verification.html': '2026-07-28 10:35:54',
    '/en/research/protocol/zkml-onchain-model-verification.html': '2026-07-28 10:35:54',
    '/research/protocol/ai-oracle-data-verification.html': '2026-07-27 15:18:36',
    '/en/research/protocol/ai-oracle-data-verification.html': '2026-07-27 15:18:36',
    '/research/protocol/prediction-market-resolution-risk.html': '2026-07-23 18:06:51',
    '/en/research/protocol/prediction-market-resolution-risk.html': '2026-07-23 18:06:51',
    '/research/governance/credit-pool-tranche-risk.html': '2026-07-23 13:41:58',
    '/en/research/governance/credit-pool-tranche-risk.html': '2026-07-23 13:41:58',
    '/research/market/options-vault-tail-risk.html': '2026-07-20 11:12:01',
    '/en/research/market/options-vault-tail-risk.html': '2026-07-20 11:12:01',
    '/research/market/perpetual-dex-vault-counterparty.html': '2026-07-20 10:07:57',
    '/en/research/market/perpetual-dex-vault-counterparty.html': '2026-07-20 10:07:57',
    '/research/governance/vote-escrow-lock-verification.html': '2026-07-16 10:07:11',
    '/en/research/governance/vote-escrow-lock-verification.html': '2026-07-16 10:07:11',
    '/research/market/auto-deleveraging-insurance-fund.html': '2026-07-15 17:56:32',
    '/en/research/market/auto-deleveraging-insurance-fund.html': '2026-07-15 17:56:32',
    '/research/protocol/liquid-staking-token-price-deviation.html': '2026-07-14 14:43:00',
    '/en/research/protocol/liquid-staking-token-price-deviation.html': '2026-07-14 14:43:00',
    '/research/governance/rwa-tokenization-trust-structure.html': '2026-07-13 17:49:22',
    '/en/research/governance/rwa-tokenization-trust-structure.html': '2026-07-13 17:49:22',
    '/research/market/mev-private-order-flow.html': '2026-07-10 17:26:57',
    '/en/research/market/mev-private-order-flow.html': '2026-07-10 17:26:57',
    '/research/market/funding-rate-divergence.html': '2026-07-10 16:00:05',
    '/en/research/market/funding-rate-divergence.html': '2026-07-10 16:00:05',
    '/research/governance/stablecoin-peg-mechanism-research-guide.html': '2026-07-10 15:36:59',
    '/en/research/governance/stablecoin-peg-mechanism-research-guide.html': '2026-07-10 15:36:59',
    '/research/governance/onchain-insurance-research-guide.html': '2026-07-10 15:17:28',
    '/en/research/governance/onchain-insurance-research-guide.html': '2026-07-10 15:17:28',
    '/research/protocol/restaking-research-guide.html': '2026-07-10 14:53:46',
    '/en/research/protocol/restaking-research-guide.html': '2026-07-10 14:53:46',
    '/research/market/swap-routing-research-guide.html': '2026-07-10 13:47:53',
    '/en/research/market/swap-routing-research-guide.html': '2026-07-10 13:47:53',
    '/research/governance/vote-market-research-guide.html': '2026-07-10 11:20:08',
    '/en/research/governance/vote-market-research-guide.html': '2026-07-10 11:20:08',
    '/research/market/liquidity-mining-research-guide.html': '2026-07-10 10:44:36',
    '/en/research/market/liquidity-mining-research-guide.html': '2026-07-10 10:44:36',
    '/research/protocol/layer2-rollup-research-guide.html': '2026-07-10 10:34:23',
    '/en/research/protocol/layer2-rollup-research-guide.html': '2026-07-10 10:34:23',
    '/research/governance/nft-collection-research-guide.html': '2026-07-09 20:10:00',
    '/en/research/governance/nft-collection-research-guide.html': '2026-07-09 20:10:00',
    '/research/market/lending-liquidation-research-guide.html': '2026-07-09 19:15:00',
    '/en/research/market/lending-liquidation-research-guide.html': '2026-07-09 19:15:00',
    '/research/market/dex-liquidity-research-guide.html': '2026-07-08 15:01:32',
    '/research/governance/airdrop-sybil-detection-research-guide.html': '2026-07-07 16:00:00',
    '/research/protocol/bridge-security-research-guide.html': '2026-07-07 12:30:00',
    '/research/protocol/oracle-price-feed-research-guide.html': '2026-07-07 11:35:00',
    '/research/basics/team-developer-activity-research-guide.html': '2026-07-07 10:00:00',
    '/research/governance/exchange-reserves-research-guide.html': '2026-07-06 20:30:00',
    '/research/governance/dao-governance-research-guide.html': '2026-07-06 17:45:00',
    '/research/protocol/contract-security-audit-guide.html': '2026-07-06 09:20:00',
    '/research/basics/tokenomics-research-guide.html': '2026-07-03 10:15:32',
    '/research/basics/research-tools-virtual-card-guide.html': '2026-07-02 15:45:00',
    '/research/basics/crypto-research-fundamentals.html': '2026-07-02 09:30:09',
    '/research/basics/onchain-data-analysis.html': '2026-07-01 22:34:44',
    '/research/governance/stablecoin-crosschain-flows.html': '2026-07-01 17:33:12',
    '/en/research/market/dex-liquidity-research-guide.html': '2026-07-08 15:01:32',
    '/en/research/governance/airdrop-sybil-detection-research-guide.html': '2026-07-07 16:00:00',
    '/en/research/protocol/bridge-security-research-guide.html': '2026-07-07 12:30:00',
    '/en/research/protocol/oracle-price-feed-research-guide.html': '2026-07-07 11:35:00',
    '/en/research/basics/team-developer-activity-research-guide.html': '2026-07-07 10:00:00',
    '/en/research/governance/exchange-reserves-research-guide.html': '2026-07-06 20:30:00',
    '/en/research/governance/dao-governance-research-guide.html': '2026-07-06 17:45:00',
    '/en/research/protocol/contract-security-audit-guide.html': '2026-07-06 09:20:00',
    '/en/research/basics/tokenomics-research-guide.html': '2026-07-03 10:15:32',
    '/en/research/basics/research-tools-virtual-card-guide.html': '2026-07-02 15:45:00',
    '/en/research/basics/crypto-research-fundamentals.html': '2026-07-02 09:30:09',
    '/en/research/basics/onchain-data-analysis.html': '2026-07-01 22:34:44',
    '/en/research/governance/stablecoin-crosschain-flows.html': '2026-07-01 17:33:12'
  };

  // --- Sidebar: add date labels, keep the recent N, link the rest to the archive page ---
  // Mobile shows the list right under the search box, so a shorter teaser (3) reads better
  // than the desktop panel's 10 — the rest is always one tap away via "查看全部文章".
  var SIDEBAR_LIMIT_DESKTOP = 10;
  var SIDEBAR_LIMIT_MOBILE = 3;
  var mobileMedia = window.matchMedia('(max-width: 880px)');
  function currentSidebarLimit() {
    return mobileMedia.matches ? SIDEBAR_LIMIT_MOBILE : SIDEBAR_LIMIT_DESKTOP;
  }
  var onArchive = location.pathname === '/articles.html' || location.pathname === '/en/articles.html';
  var nav = document.querySelector('.sidebar-nav');
  var sidebarItems = [];
  var sidebarHeading = null;
  var sidebarMoreLink = null;
  var sidebarCollapsed = false;

  if (nav) {
    sidebarItems = Array.prototype.slice.call(nav.querySelectorAll('.side-item'));
    sidebarItems.forEach(function (a) {
      var href = a.getAttribute('href');
      var d = DATES[href];
      var body = a.querySelector('.side-body');
      var descEl = a.querySelector('.side-desc');

      if (location.pathname === href) {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
      }

      if (d && body && descEl && !body.querySelector('.side-date')) {
        // Wrap the description so the date badge sits beside it on the same row instead of its own line.
        // The line-clamp box goes in its own flex child (descWrap) because -webkit-box ignores flex-shrink directly.
        var metaWrap = document.createElement('span');
        metaWrap.className = 'side-meta';
        var descWrap = document.createElement('span');
        descWrap.className = 'side-desc-wrap';
        descEl.parentNode.insertBefore(metaWrap, descEl);
        descWrap.appendChild(descEl);
        metaWrap.appendChild(descWrap);
        var badge = document.createElement('span');
        badge.className = 'side-date';
        var iso = d.replace(' ', 'T') + '+08:00';
        badge.innerHTML = '<svg class="side-cal" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M3 10h18M8 3v4M16 3v4"></path></svg><span class="sr-only">' + STR.publishedOn + '</span><time datetime="' + iso + '">' + d + '</time>';
        metaWrap.appendChild(badge);
      }
    });

    var aside = nav.closest('.sidebar');
    sidebarHeading = aside && aside.querySelector('h2 .sidebar-heading-text');

    // Restores the default (non-search) sidebar state: recent N items + "view all" link if collapsed.
    // Re-evaluates the limit each call so resizing across the mobile breakpoint updates it live.
    function showDefaultSidebar() {
      var limit = currentSidebarLimit();
      sidebarCollapsed = sidebarItems.length > limit;
      if (sidebarCollapsed) {
        sidebarItems.forEach(function (a, i) {
          a.style.display = (i >= limit && !a.classList.contains('active')) ? 'none' : '';
        });
        if (sidebarHeading) sidebarHeading.textContent = STR.recentHeading;
        if (!onArchive) {
          if (!sidebarMoreLink) {
            sidebarMoreLink = document.createElement('a');
            sidebarMoreLink.className = 'side-more';
            sidebarMoreLink.href = IS_EN ? '/en/articles.html' : '/articles.html';
            sidebarMoreLink.textContent = STR.viewAll;
            nav.appendChild(sidebarMoreLink);
          }
          sidebarMoreLink.style.display = '';
        }
      } else {
        sidebarItems.forEach(function (a) { a.style.display = ''; });
        if (sidebarHeading) sidebarHeading.textContent = STR.allHeading;
        if (sidebarMoreLink) sidebarMoreLink.style.display = 'none';
      }
    }
    showDefaultSidebar();

    // --- Mobile: the "近期文章" panel starts collapsed (heading only) since it now sits
    // right under the search box, ahead of the page's actual content. Desktop never collapses.
    var sidebarToggle = aside && aside.querySelector('h2');
    function setSidebarCollapsed(collapsed) {
      if (!aside) return;
      aside.classList.toggle('is-collapsed', collapsed);
      if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
    }
    if (sidebarToggle) {
      sidebarToggle.setAttribute('role', 'button');
      sidebarToggle.setAttribute('tabindex', '0');
      sidebarToggle.addEventListener('click', function () {
        if (!mobileMedia.matches) return;
        setSidebarCollapsed(!aside.classList.contains('is-collapsed'));
      });
      sidebarToggle.addEventListener('keydown', function (e) {
        if (!mobileMedia.matches) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSidebarCollapsed(!aside.classList.contains('is-collapsed'));
        }
      });
    }
    setSidebarCollapsed(mobileMedia.matches);

    mobileMedia.addEventListener('change', function (e) {
      // Don't clobber an in-progress search — it'll pick up the new limit/collapse state next time it's cleared.
      var searchInput = document.querySelector('.sidebar-search-input');
      if (!searchInput || !searchInput.value.trim()) {
        showDefaultSidebar();
        setSidebarCollapsed(e.matches);
      }
    });

    // --- Sidebar search: filters the visible article list in place (reads titles/descriptions already in the DOM) ---
    var searchInput = document.querySelector('.sidebar-search-input');
    var searchWrap = document.querySelector('.sidebar-search');
    var searchClear = document.querySelector('.sidebar-search-clear');
    if (searchInput && searchWrap) {
      var emptyMsg = document.createElement('p');
      emptyMsg.className = 'sidebar-search-empty';
      emptyMsg.hidden = true;
      emptyMsg.textContent = STR.noMatch;
      nav.parentNode.insertBefore(emptyMsg, nav.nextSibling);

      var applySearch = function () {
        var q = searchInput.value.trim().toLowerCase();
        searchWrap.classList.toggle('has-value', !!q);
        if (!q) {
          showDefaultSidebar();
          setSidebarCollapsed(mobileMedia.matches);
          emptyMsg.hidden = true;
          return;
        }
        setSidebarCollapsed(false);
        if (sidebarMoreLink) sidebarMoreLink.style.display = 'none';
        var anyMatch = false;
        sidebarItems.forEach(function (a) {
          var titleEl = a.querySelector('.side-title');
          var descEl = a.querySelector('.side-desc');
          var title = titleEl ? titleEl.textContent.toLowerCase() : '';
          var desc = descEl ? descEl.textContent.toLowerCase() : '';
          var match = title.indexOf(q) !== -1 || desc.indexOf(q) !== -1;
          a.style.display = match ? '' : 'none';
          if (match) anyMatch = true;
        });
        emptyMsg.hidden = anyMatch;
        if (sidebarHeading) sidebarHeading.textContent = STR.searchHeading;
      };

      searchInput.addEventListener('input', applySearch);
      if (searchClear) {
        searchClear.addEventListener('click', function () {
          searchInput.value = '';
          applySearch();
          searchInput.focus();
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && document.activeElement === searchInput && searchInput.value) {
          searchInput.value = '';
          applySearch();
        }
      });
    }
  } else {
    // No sidebar list on this page — search filters whatever list is shown in the main
    // column instead: the archive page's title list, or the homepage's teaser card grid.
    var archiveList = document.querySelector('.archive-list');
    var cardGrid = document.querySelector('.post-list .card-grid');
    var listEl = archiveList || cardGrid;
    var searchInput2 = document.querySelector('.sidebar-search-input');
    var searchWrap2 = document.querySelector('.sidebar-search');
    var searchClear2 = document.querySelector('.sidebar-search-clear');
    // Topic-tag row atop the archive page (articles.html only) — clicking a tag filters
    // the list below by each item's data-topic, combined with any active text search.
    var topicButtons = archiveList ? Array.prototype.slice.call(document.querySelectorAll('.topic-tag-btn[data-topic]')) : [];
    var activeTopic = null;
    if (listEl && searchInput2 && searchWrap2) {
      var itemSelector = archiveList ? '.archive-item' : '.post-card';
      var titleSelector = archiveList ? '.archive-title' : '.post-card-title';
      var descSelector = archiveList ? null : '.post-card-desc';
      var archiveItems = Array.prototype.slice.call(listEl.querySelectorAll(itemSelector));
      var emptyMsg2 = document.createElement('p');
      emptyMsg2.className = 'sidebar-search-empty';
      emptyMsg2.hidden = true;
      emptyMsg2.textContent = STR.noMatch;
      listEl.parentNode.insertBefore(emptyMsg2, listEl.nextSibling);

      var applyArchiveSearch = function () {
        var q = searchInput2.value.trim().toLowerCase();
        searchWrap2.classList.toggle('has-value', !!q);
        // Homepage only: collapse the hero/featured sections while searching so the
        // filtered "最新文章" grid sits right under the search box instead of way down the page.
        document.body.classList.toggle('is-searching', !!q && !!cardGrid);
        var matches = [];
        archiveItems.forEach(function (li) {
          var topicOk = !activeTopic || li.getAttribute('data-topic') === activeTopic;
          if (!topicOk) { li.style.display = 'none'; return; }
          var titleEl = li.querySelector(titleSelector);
          var descEl = descSelector ? li.querySelector(descSelector) : null;
          var title = titleEl ? titleEl.textContent.toLowerCase() : '';
          var desc = descEl ? descEl.textContent.toLowerCase() : '';
          var match = !q || title.indexOf(q) !== -1 || desc.indexOf(q) !== -1;
          if (match) matches.push(li);
          else li.style.display = 'none';
        });
        emptyMsg2.hidden = matches.length > 0;
        // Archive page: re-paginate over just the matching subset (same 20/page as
        // unfiltered), so a filtered result set doesn't turn into one long scroll.
        // Other pages (homepage teaser grid) have no true paginator — just show matches.
        if (archivePaginator) archivePaginator.setItems(matches);
        else matches.forEach(function (li) { li.style.display = ''; });
      };

      topicButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var topic = btn.getAttribute('data-topic');
          activeTopic = activeTopic === topic ? null : topic;
          topicButtons.forEach(function (b) { b.classList.toggle('is-active', b === btn && activeTopic !== null); });
          applyArchiveSearch();
        });
      });

      searchInput2.addEventListener('input', applyArchiveSearch);
      if (searchClear2) {
        searchClear2.addEventListener('click', function () {
          searchInput2.value = '';
          applyArchiveSearch();
          searchInput2.focus();
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && document.activeElement === searchInput2 && searchInput2.value) {
          searchInput2.value = '';
          applyArchiveSearch();
        }
      });
    }
  }

  if (location.pathname.indexOf('/research/') === 0 || location.pathname.indexOf('/en/research/') === 0) {
    var articlesLink = document.querySelector('.site-nav a[href="/articles.html"], .site-nav a[href="/en/articles.html"]');
    if (articlesLink) {
      articlesLink.classList.add('active');
      articlesLink.setAttribute('aria-current', 'page');
    }
  }

  var pager = document.querySelector('.pager');
  // --- Archive page: paginate the titles list. applyArchiveSearch() (defined above, called
  // below and on every filter/search change) hands this paginator whatever subset currently
  // matches, so filtered results stay paginated too instead of one long unpaginated scroll.
  var archive = document.querySelector('.archive-list');
  var archivePaginator = archive
    ? paginate(archive, Array.prototype.slice.call(archive.querySelectorAll('.archive-item')), 20, pager)
    : null;

  // Makes footer/nav "hot topic" links addressable: /articles.html?topic=protocol
  // pre-selects and applies that chip's filter on load, same idea as the ?q= search backfill.
  // Must run AFTER the paginate() call above, which otherwise re-shows/hides items by
  // page position and clobbers whatever display values a filter set during page load.
  if (typeof topicButtons !== 'undefined' && typeof applyArchiveSearch !== 'undefined') {
    var urlTopic = new URLSearchParams(location.search).get('topic');
    if (urlTopic) {
      var matchBtn = topicButtons.filter(function (b) { return b.getAttribute('data-topic') === urlTopic; })[0];
      if (matchBtn) {
        activeTopic = urlTopic;
        matchBtn.classList.add('is-active');
        applyArchiveSearch();
      }
    }
  }

  // --- Back-to-top: fades in once you've scrolled past ~one screen, not just near the bottom ---
  var backToTop = document.createElement('button');
  backToTop.type = 'button';
  backToTop.className = 'back-to-top';
  backToTop.setAttribute('aria-label', STR.backToTop);
  backToTop.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>';
  document.body.appendChild(backToTop);
  var updateBackToTop = function () { backToTop.classList.toggle('is-visible', window.scrollY > 480); };
  var backToTopTicking = false;
  var requestBackToTopUpdate = function () {
    if (backToTopTicking) return;
    backToTopTicking = true;
    requestAnimationFrame(function () { updateBackToTop(); backToTopTicking = false; });
  };
  updateBackToTop();
  window.addEventListener('scroll', requestBackToTopUpdate, { passive: true });
  backToTop.addEventListener('click', function () {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  });

  // --- Article page: highlight the current section in the right-rail TOC while scrolling ---
  var tocRail = document.querySelector('.article-columns .toc');
  if (tocRail && 'IntersectionObserver' in window) {
    var tocLinks = Array.prototype.slice.call(tocRail.querySelectorAll('a[href^="#"]'));
    var tocSections = tocLinks
      .map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); })
      .filter(Boolean);
    var setActiveTocLink = function (id) {
      tocLinks.forEach(function (a) {
        a.classList.toggle('active', a.getAttribute('href') === '#' + id);
      });
    };
    var visibleTocSections = new Set();
    var tocObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) visibleTocSections.add(entry.target.id);
        else visibleTocSections.delete(entry.target.id);
      });
      if (visibleTocSections.size) {
        var topMost = tocSections.find(function (s) { return visibleTocSections.has(s.id); });
        if (topMost) setActiveTocLink(topMost.id);
      }
    }, { rootMargin: '-96px 0px -70% 0px', threshold: 0 });
    tocSections.forEach(function (s) { tocObserver.observe(s); });
  }

  // --- Homepage: featured-article carousel ---
  var carousel = document.getElementById('featured-carousel');
  if (carousel) {
    var track = carousel.querySelector('.carousel-track');
    var slides = Array.prototype.slice.call(carousel.querySelectorAll('.carousel-slide'));
    var dots = Array.prototype.slice.call(carousel.querySelectorAll('.carousel-dot'));
    var index = 0;
    var timer = null;
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function render() {
      track.style.transform = 'translateX(-' + (index * 100) + '%)';
      dots.forEach(function (d, i) {
        d.classList.toggle('is-active', i === index);
        d.setAttribute('aria-selected', i === index ? 'true' : 'false');
      });
    }
    function goTo(i) {
      index = (i + slides.length) % slides.length;
      render();
    }
    function next() { goTo(index + 1); }
    function prev() { goTo(index - 1); }
    function startAuto() {
      if (reduceMotion || slides.length < 2) return;
      stopAuto();
      timer = setInterval(next, 6000);
    }
    function stopAuto() { if (timer) { clearInterval(timer); timer = null; } }

    dots.forEach(function (d, i) {
      d.addEventListener('click', function () { goTo(i); startAuto(); });
    });
    carousel.addEventListener('mouseenter', stopAuto);
    carousel.addEventListener('mouseleave', startAuto);
    carousel.addEventListener('focusin', stopAuto);
    carousel.addEventListener('focusout', startAuto);

    // basic touch swipe support
    var touchStartX = null;
    track.addEventListener('touchstart', function (e) { touchStartX = e.touches[0].clientX; }, { passive: true });
    track.addEventListener('touchend', function (e) {
      if (touchStartX === null) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 40) { dx < 0 ? next() : prev(); startAuto(); }
      touchStartX = null;
    }, { passive: true });

    render();
    startAuto();
  }
})();
