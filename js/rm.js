/* rm.js — tabela "Os meus RM" (lente Força).
 *
 * Um RM por movimento: o máximo de uma repetição que já fizeste. Pode ser
 * escrito à mão (sem data = "de sempre") ou entrar sozinho quando guardas um
 * single marcado RM acima do registado. Onde há RM:
 *   · é ele o 1RM usado em todas as tabelas (vence as estimativas);
 *   · cada série mostra a sua % do RM, e a intensidade (leve/moderado/pesado)
 *     sai dessa % em vez de do melhor estimado.
 * Ao lado de cada RM mostra-se o 1RM estimado dos treinos recentes, para se
 * ver se o RM está desactualizado (estimativa acima dele = hora de testar).
 *
 * Carregado antes do app.js; usa os globais dele só quando é chamado. */

function renderRmTable(allSets, dateBySession) {
  const host = $('#rm-list');
  const since = addDaysISO(todayISO(), -90);

  // Melhor 1RM estimado de cada movimento nos últimos 90 dias.
  const recent = {};
  allSets.forEach((s) => {
    const d = dateBySession[s.sessionId];
    if (!d || d < since || s.warmup || !(s.weightKg > 0) || !(s.reps > 0)) return;
    const v = setE1rm(s);
    if (!recent[s.exerciseId] || v > recent[s.exerciseId].v) recent[s.exerciseId] = { v: v, date: d };
  });

  const ids = Object.keys(prMap).sort((a, b) => exerciseName(a).localeCompare(exerciseName(b), 'en'));
  $('#rm-count').textContent = ids.length ? ids.length + (ids.length === 1 ? ' movimento' : ' movimentos') : '';

  if (!ids.length) {
    host.innerHTML = '<p class="chart-empty">Ainda não registaste RM. Acrescenta os teus máximos em baixo.</p>';
  } else {
    host.innerHTML = '';
    ids.forEach((id) => {
      const p = prMap[id];
      const r = recent[id];
      const pct = r ? (r.v / p.kg) * 100 : null;
      const above = r && r.v > p.kg;

      const row = document.createElement('div');
      row.className = 'rm-row' + (above ? ' is-above' : '');
      row.innerHTML =
        '<button type="button" class="rm-main">' +
          '<span class="rm-name">' + escapeHtml(exerciseName(id)) +
            '<small>' + (p.date ? prettyDate(p.date) : 'de sempre') + '</small></span>' +
          '<span class="rm-kg">' + dec(p.kg, p.kg % 1 ? 1 : 0) + '<small> kg</small></span>' +
          '<span class="rm-now">' + (r
            ? '≈' + Math.round(r.v) + ' kg<small>' + Math.round(pct) + '% do RM' +
              (above ? ' · testa!' : '') + '</small>'
            : '<small>sem treino recente</small>') + '</span>' +
        '</button>' +
        '<button type="button" class="set-remove" aria-label="Apagar RM de ' + escapeHtml(exerciseName(id)) + '">×</button>';
      row.querySelector('.rm-main').addEventListener('click', () => fillRmForm(id));
      row.querySelector('.set-remove').addEventListener('click', async () => {
        if (!confirm('Apagar o RM de ' + exerciseName(id) + '?')) return;
        await DB.deletePr(id);
        await loadPrs();
        renderEvolution();
        toast('RM apagado');
      });
      host.appendChild(row);
    });
  }

  syncRmPick();
}

let rmPicked = null;    // movimento escolhido no formulário

function syncRmPick() {
  if (rmPicked && !exercisesById[rmPicked]) rmPicked = null;
  $('#rm-pick').textContent = rmPicked ? exerciseName(rmPicked) : 'Escolher movimento';
}

function fillRmForm(id) {
  rmPicked = id;
  const p = prMap[id];
  syncRmPick();
  $('#rm-kg').value = p ? p.kg : '';
  $('#rm-date').value = p && p.date ? p.date : '';
  $('#rm-save').textContent = p ? 'Actualizar' : 'Guardar';
  $('#rm-kg').focus();
}

async function saveRmForm() {
  const id = rmPicked;
  const kg = numOrNull($('#rm-kg').value);
  if (!id) return toast('Escolhe o movimento.');
  if (!(kg > 0)) return toast('Indica a carga do RM.');
  const date = $('#rm-date').value || null;
  await DB.savePr({ exerciseId: id, kg: kg, date: date, updatedAt: new Date().toISOString() });
  await loadPrs();
  rmPicked = null;
  $('#rm-kg').value = '';
  $('#rm-date').value = '';
  $('#rm-save').textContent = 'Guardar';
  await renderEvolution();
  toast('RM de ' + exerciseName(id) + ': ' + kg + ' kg');
}

function bindRmEvents() {
  $('#rm-save').addEventListener('click', saveRmForm);
  $('#rm-pick').addEventListener('click', () => openPicker({
    title: 'Movimento do RM', selectedId: rmPicked, onPick: ([id]) => fillRmForm(id)
  }));
}
