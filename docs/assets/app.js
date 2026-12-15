(function () {
  var R = window.RADAR;
  var MINTS = window.MINTS || {};
  var fmtUsd = function (v) {
    if (v === null || v === undefined || !isFinite(v)) return 'n/a';
    var a = Math.abs(v);
    if (a >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + v.toFixed(a < 1 ? 4 : 2);
  };
  var fmtPp = function (v) { return (v >= 0 ? '+' : '') + v.toFixed(2) + 'pp'; };
  var fmtPct = function (v) { return v === null || v === undefined || !isFinite(v) ? 'n/a' : (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };

  // ---------- board ----------
  var boardEl = document.getElementById('board');
  if (boardEl && R) {
    var state = { win: '7d', q: '' };
    var countEl = document.getElementById('count');

    function shareBar(row, maxShare) {
      var nowPct = maxShare ? (row.shareNow / maxShare) * 100 : 0;
      var pastPct = maxShare ? (row.sharePast / maxShare) * 100 : 0;
      var col = row.deltaPp >= 0 ? '#14F195' : '#ff5c7a';
      return '<div class="sharebar">' +
        '<div class="fill" style="width:' + nowPct.toFixed(1) + '%;background:' + col + '"></div>' +
        '<div class="tick" style="left:' + pastPct.toFixed(1) + '%" title="share at the start of the window"></div>' +
        '</div>';
    }

    function render() {
      var rows = R.boards[state.win] || [];
      var q = state.q.trim().toLowerCase();
      if (q) {
        rows = rows.filter(function (r) {
          return r.label.toLowerCase().indexOf(q) >= 0 || (r.haystack || '').indexOf(q) >= 0;
        });
      }
      var maxShare = Math.max.apply(null, (R.boards[state.win] || []).map(function (r) { return r.shareNow; }));
      boardEl.innerHTML = rows.map(function (r, i) {
        return '<a class="row" href="sector/' + r.key + '.html">' +
          '<div class="rank">' + (i + 1) + '</div>' +
          '<div class="name">' + r.label + '<span class="sub">' + r.coins + ' tokens · ' + fmtUsd(r.mcapNow) + '</span></div>' +
          '<div class="bar-cell">' + shareBar(r, maxShare) + '</div>' +
          '<div class="delta ' + (r.deltaPp >= 0 ? 'up' : 'down') + '">' + fmtPp(r.deltaPp) + '</div>' +
          '<div class="mc">' + fmtPct(r.mcapChangePct) + '</div>' +
          '<div class="mover">' + (r.mover ? '<b>' + r.mover.symbol + '</b> ' + fmtPct(r.mover.chg) : '') + '</div>' +
        '</a>';
      }).join('');
      if (countEl) {
        countEl.textContent = rows.length + ' of ' + (R.boards[state.win] || []).length + ' narratives · window ' + state.win;
      }
    }

    document.querySelectorAll('.segmented button[data-window]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.segmented button[data-window]').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        state.win = b.getAttribute('data-window');
        render();
      });
    });
    var qEl = document.getElementById('q');
    if (qEl) qEl.addEventListener('input', function () { state.q = qEl.value; render(); });
    render();
  }

  // ---------- wallet ----------
  var goBtn = document.getElementById('go');
  if (goBtn) {
    var out = document.getElementById('wout');
    var status = document.getElementById('wstatus');
    var RPC = 'https://api.mainnet-beta.solana.com';
    var SOL_MINT = 'So11111111111111111111111111111111111111112';

    function rpc(method, params) {
      return fetch(RPC, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.error) throw new Error(j.error.message);
        return j.result;
      });
    }

    function read(address) {
      status.textContent = 'reading token accounts…';
      return Promise.all([
        rpc('getTokenAccountsByOwner', [address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }]),
        rpc('getBalance', [address])
      ]).then(function (res) {
        var accounts = res[0].value || [];
        var holdings = {};
        accounts.forEach(function (acc) {
          var info = acc.account.data.parsed.info;
          var mint = info.mint;
          var amt = info.tokenAmount.uiAmount;
          if (!amt) return;
          holdings[mint] = (holdings[mint] || 0) + amt;
        });
        return { holdings: holdings, lamports: res[1].value };
      });
    }

    function renderExposure(address, data) {
      var rows = {};
      var total = 0;
      var unknown = 0;
      Object.keys(data.holdings).forEach(function (mint) {
        var meta = MINTS[mint];
        var amount = data.holdings[mint];
        if (!meta) { unknown += 1; return; }
        var price = meta.price || 0;
        var value = amount * price;
        if (!rows[meta.sector]) rows[meta.sector] = { label: meta.sectorLabel, value: 0, tokens: [] };
        rows[meta.sector].value += value;
        rows[meta.sector].tokens.push(meta.symbol + ' ' + (value > 0 ? fmtUsd(value) : amount.toFixed(2)));
        total += value;
      });
      var solValue = (data.lamports / 1e9) * ((R && R.sol && R.sol.priceUsd) || 0);
      var list = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.value - a.value; });
      var html = '';
      if (solValue > 0) {
        html += '<div class="wrow"><div><strong>SOL (native)</strong><span class="muted"> ' + (data.lamports / 1e9).toFixed(4) + ' SOL</span></div><div class="bar"><span style="width:100%"></span></div><div class="muted" style="text-align:right">' + fmtUsd(solValue) + '</div></div>';
      }
      html += list.map(function (r) {
        var pct = total ? Math.round((r.value / total) * 100) : 0;
        return '<div class="wrow"><div><strong>' + r.label + '</strong><span class="muted"> ' + r.tokens.slice(0, 3).join(' · ') + '</span></div>' +
          '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
          '<div class="muted" style="text-align:right">' + fmtUsd(r.value) + '</div></div>';
      }).join('');
      if (!html) {
        html = '<p class="muted">No tracked SPL tokens and no SOL in this wallet.</p>';
      }
      out.innerHTML = html + '<p class="muted" style="margin-top:12px">' + Object.keys(data.holdings).length + ' SPL token accounts read, ' + unknown + ' not in the tracked set, ' + Object.keys(MINTS).length + ' tracked mints. Values use the snapshot price; reconnect with a key for live pricing.</p>';
      status.textContent = 'done';
    }

    goBtn.addEventListener('click', function () {
      var address = (document.getElementById('addr').value || '').trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
        status.textContent = 'that does not look like a Solana address';
        return;
      }
      read(address).then(function (data) { renderExposure(address, data); })
        .catch(function (err) { status.textContent = 'RPC error: ' + err.message; });
    });
  }
})();
