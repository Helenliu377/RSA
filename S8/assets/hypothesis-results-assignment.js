(() => {
  'use strict';

  const slide = document.getElementById('assignment-hypothesis-results');
  if (!slide) return;
  const {openDatabase, read, write, renderPng} = window.Session8AssignmentEvidence;
  const body = slide.querySelector('tbody');
  const title = slide.querySelector('#hypothesis-table-title').textContent;
  const columns = [...slide.querySelectorAll('thead th')].map(cell => cell.textContent);
  const add = slide.querySelector('[data-hypothesis-add]');
  const reset = slide.querySelector('[data-hypothesis-reset]');
  const exportButton = slide.querySelector('[data-hypothesis-export]');
  const status = slide.querySelector('.hypothesis-status');
  const tests = ['t-test', 'ANOVA', 'Regression', 'Other'];
  const decisions = ['Supported', 'Not supported'];
  const minimumRows = 3;
  const emptyRow = () => ({test: '', customTest: '', result: '', decision: ''});
  const defaultRows = () => Array.from({length: minimumRows}, emptyRow);
  const hypothesis = index => 'H' + String(index + 1).replace(/[0-9]/g, digit => '₀₁₂₃₄₅₆₇₈₉'[digit]);
  let rows = defaultRows();
  let db;

  function save() {
    if (db) write(db, 'rows', rows).catch(() => {
      status.textContent = 'Local saving failed. Export your work before leaving.';
    });
  }

  function testControl(row, label) {
    const details = document.createElement('details');
    details.className = 'hypothesis-test';
    const summary = document.createElement('summary');
    const options = document.createElement('div');
    options.className = 'hypothesis-test-options';
    const custom = document.createElement('input');
    custom.type = 'text';
    custom.placeholder = 'Specify test';
    custom.setAttribute('aria-label', label + ' custom test');
    custom.value = row.customTest;
    custom.addEventListener('input', () => {
      row.customTest = custom.value;
      save();
    });

    function update() {
      summary.textContent = row.test || 'Select test';
      summary.setAttribute('aria-label', label + ' test: ' + summary.textContent);
      custom.hidden = row.test !== 'Other';
    }

    tests.forEach(test => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = test;
      button.addEventListener('click', () => {
        row.test = test;
        details.open = false;
        update();
        save();
        (test === 'Other' ? custom : summary).focus();
      });
      options.append(button);
    });
    details.append(summary, options);
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      for (const other of body.querySelectorAll('.hypothesis-test[open]')) {
        if (other !== details) other.open = false;
      }
      options.scrollIntoView({block: 'nearest', inline: 'nearest'});
    });
    details.addEventListener('keydown', event => {
      if (event.key === 'Escape' && details.open) {
        details.open = false;
        summary.focus();
      }
    });
    update();
    return [details, custom];
  }

  function decisionControl(row, label) {
    const group = document.createElement('div');
    group.className = 'hypothesis-decisions';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label + ' decision');
    for (const decision of decisions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = decision;
      button.setAttribute('aria-pressed', String(row.decision === decision));
      button.addEventListener('click', () => {
        row.decision = decision;
        for (const option of group.children) {
          option.setAttribute('aria-pressed', String(option === button));
        }
        save();
      });
      group.append(button);
    }
    return group;
  }

  function renderRows() {
    body.replaceChildren();
    rows.forEach((row, index) => {
      const tr = body.insertRow();
      const label = hypothesis(index);
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = label;
      tr.append(heading);
      if (index >= minimumRows) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'hypothesis-remove';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + label);
        remove.addEventListener('click', () => {
          rows.splice(index, 1);
          save();
          renderRows();
          add.focus();
        });
        heading.append(remove);
      }

      tr.insertCell().append(...testControl(row, label));
      const result = document.createElement('textarea');
      result.rows = 1;
      result.spellcheck = false;
      result.value = row.result;
      result.setAttribute('aria-label', label + ' Result (APA)');
      result.addEventListener('input', () => {
        row.result = result.value;
        save();
      });
      tr.insertCell().append(result);
      tr.insertCell().append(decisionControl(row, label));
    });
  }

  document.addEventListener('click', event => {
    for (const menu of body.querySelectorAll('.hypothesis-test[open]')) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });

  add.addEventListener('click', () => {
    rows.push(emptyRow());
    save();
    renderRows();
    body.lastElementChild.querySelector('textarea').focus();
  });
  reset.addEventListener('click', async () => {
    if (!window.confirm('Reset all hypothesis testing results?')) return;
    rows = defaultRows();
    renderRows();
    try {
      if (db) await write(db, 'rows', null);
      status.textContent = 'Assignment Task 4 reset.';
    } catch {
      status.textContent = 'The table was cleared. Browser storage could not be reset.';
    }
  });

  const width = 2000;
  const margin = 72;
  const widths = [278, 371, 761, 446];
  const ink = '#202d36';
  const measurement = document.createElement('canvas').getContext('2d');

  function wrap(text, availableWidth) {
    return text.split(/\r?\n/).flatMap(paragraph => {
      const lines = [];
      let line = '';
      for (const word of paragraph.split(/(\s+)/)) {
        if (line.trim() && measurement.measureText(line + word).width > availableWidth) {
          lines.push(line.trimEnd());
          line = '';
          if (!word.trim()) continue;
        }
        for (const character of word) {
          if (line && measurement.measureText(line + character).width > availableWidth) {
            lines.push(line.trimEnd());
            line = '';
          }
          line += character;
        }
      }
      lines.push(line.trimEnd());
      return lines;
    });
  }

  function tableBlock(values, header = false) {
    const font = (header ? 600 : 400) + ' 32px Arial';
    measurement.font = font;
    const cells = values.map((value, index) => wrap(value, widths[index] - 40));
    const height = Math.max(72, 27 + Math.max(...cells.map(lines => lines.length)) * 44);
    return {height, paint(ctx) {
      if (header) {
        ctx.fillStyle = '#edf2f5';
        ctx.fillRect(margin, 0, width - 2 * margin, height);
      }
      ctx.fillStyle = ink;
      ctx.font = font;
      let x = margin;
      cells.forEach((lines, index) => {
        lines.forEach((line, row) => ctx.fillText(line, x + 20, 46 + row * 44));
        x += widths[index];
      });
      ctx.fillStyle = '#d9e0e4';
      ctx.fillRect(margin, height - 2, width - 2 * margin, 2);
    }};
  }

  exportButton.addEventListener('click', async () => {
    exportButton.disabled = true;
    reset.disabled = true;
    status.textContent = 'Preparing PNG…';
    const blocks = [{height: 112, paint(ctx) {
      ctx.fillStyle = ink;
      ctx.font = '600 46px Arial';
      ctx.fillText(title, margin, 72);
    }}, tableBlock(columns, true)];
    rows.forEach(({test, customTest, result, decision}, index) => {
      const testName = test === 'Other' ? customTest : test;
      if (testName.trim() || result.trim() || decision) {
        blocks.push(tableBlock([hypothesis(index), testName, result, decision]));
      }
    });
    try {
      const blob = await renderPng(blocks, width);
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = 'Step-4-Hypothesis-Testing-Results.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      status.textContent = 'PNG exported.';
    } catch {
      status.textContent = 'PNG export could not finish. Your results are still on the slide.';
    } finally {
      exportButton.disabled = false;
      reset.disabled = false;
    }
  });

  (async () => {
    try {
      db = await openDatabase('session8_hypothesis_testing_v1');
      const stored = await read(db, 'rows');
      if (stored) rows = stored.map(row => {
        if (typeof row.customTest === 'string') return row;
        const match = tests.slice(0, -1).find(test => test.toLowerCase() === row.test.trim().toLowerCase());
        return {...row, test: match || (row.test.trim() ? 'Other' : ''), customTest: match ? '' : row.test};
      });
    } catch {
      status.textContent = 'Local saving is unavailable in this browser. Export your work before leaving.';
    } finally {
      renderRows();
      [add, reset, exportButton].forEach(button => { button.disabled = false; });
    }
  })();
})();
