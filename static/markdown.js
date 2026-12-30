/* Offline XSS-safe Markdown + OneNote renderer, link extractor, task toggler & templates */
window.FolioMarkdown = (function () {
  const SAFE_INLINE = {
    'u': '<u>', '/u': '</u>',
    'mark': '<mark>', '/mark': '</mark>',
    'sub': '<sub>', '/sub': '</sub>',
    'sup': '<sup>', '/sup': '</sup>',
  };

  const TEMPLATES = [
    {
      id: 'meeting',
      label: 'Meeting Notes',
      title: 'Meeting Notes',
      content:
        '# Meeting Notes\n\n' +
        '**Date:** {date}\n' +
        '**Attendees:** Name, Name\n' +
        '**Links:** [Agenda](https://example.com)\n\n' +
        '---\n\n' +
        '## Discussion Points\n\n' +
        '- Point 1\n' +
        '- Point 2\n\n' +
        '## Decisions\n\n' +
        '> <mark>Key decision goes here.</mark>\n\n' +
        '## Action Items\n\n' +
        '- [ ] Follow up with team\n' +
        '- [ ] Share summary notes\n',
    },
    {
      id: 'daily',
      label: 'Daily Planner',
      title: 'Daily Plan — {short_date}',
      content:
        '# Daily Plan — {date}\n\n' +
        '## Top 3 Priorities\n\n' +
        '- [ ] Priority 1\n' +
        '- [ ] Priority 2\n' +
        '- [ ] Priority 3\n\n' +
        '## Schedule\n\n' +
        '| Time | Focus |\n' +
        '| :--- | :--- |\n' +
        '| 09:00 | Deep work |\n' +
        '| 12:00 | Lunch / Break |\n' +
        '| 14:00 | Tasks & calls |\n' +
        '| 17:00 | Wrap up |\n\n' +
        '## Quick Links & Notes\n\n' +
        '- \n',
    },
    {
      id: 'project',
      label: 'Project Brief',
      title: 'Project Brief',
      content:
        '# Project Brief\n\n' +
        '**Status:** Planning · **Updated:** {date}\n\n' +
        '## Goal\n' +
        'Describe what this project achieves in 2–3 sentences.\n\n' +
        '## Useful Links\n' +
        '- [Reference](https://example.com)\n' +
        '- Related note: [[Welcome to Folio]]\n\n' +
        '## Milestones\n\n' +
        '| Phase | Target | Status |\n' +
        '| :--- | :--- | :--- |\n' +
        '| Discovery | Week 1 | In Progress |\n' +
        '| Build | Week 3 | Planned |\n' +
        '| Finish | Week 5 | Upcoming |\n\n' +
        '## Checklist\n' +
        '- [ ] Define scope\n' +
        '- [ ] Gather links\n' +
        '- [ ] Review draft\n',
    },
    {
      id: 'study',
      label: 'Study & Research',
      title: 'Study Notes',
      content:
        '# Topic Title\n\n' +
        '**Source:** [Paste URL](https://example.com)\n' +
        '**Captured:** {date}\n\n' +
        '## Core Ideas\n' +
        '- **Idea A:** short summary\n' +
        '- **Idea B:** short summary\n\n' +
        '> <mark>Key quote or takeaway worth remembering.</mark>\n\n' +
        '## Questions\n' +
        '- [ ] Question 1\n' +
        '- [ ] Question 2\n',
    },
    {
      id: 'checklist',
      label: 'Quick Checklist',
      title: 'Checklist',
      content:
        '# Checklist\n\n' +
        '### Urgent\n' +
        '- [ ] Item 1\n' +
        '- [ ] Item 2\n\n' +
        '### Later\n' +
        '- [ ] Item 3\n' +
        '- [ ] Item 4\n',
    },
  ];

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeUrl(raw) {
    const u = String(raw || '').trim();
    if (!u) return '';
    const lower = u.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
      return '';
    }
    if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
    return 'https://' + u;
  }

  function formatTemplate(tpl) {
    const now = new Date();
    const dateStr = now.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const shortDate = now.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return {
      title: tpl.title.replace('{date}', dateStr).replace('{short_date}', shortDate),
      content: tpl.content.replace(/\{date\}/g, dateStr).replace(/\{short_date\}/g, shortDate),
    };
  }

  function buildWikiLookup(notes) {
    const map = new Map();
    for (const n of notes || []) {
      map.set(String(n.id).toLowerCase(), n);
      if (n.title) {
        const key = n.title.trim().toLowerCase();
        if (!map.has(key)) map.set(key, n);
      }
    }
    return map;
  }

  function extractLinks(content, notes) {
    const text = String(content || '');
    const external = [];
    const extSeen = new Set();

    // 1. Explicit [label](url)
    const mdLinkRe = /\[([^\]]+)\]\(([^)\s]+)\)/g;
    let m;
    while ((m = mdLinkRe.exec(text)) !== null) {
      const url = normalizeUrl(m[2]);
      if (!url || /^(mailto:|tel:)/i.test(url) || extSeen.has(url)) continue;
      extSeen.add(url);
      external.push({ label: m[1].trim() || url, url });
    }

    // 2. Bare URLs outside markdown links
    const stripped = text.replace(mdLinkRe, ' ');
    const bareRe = /(https?:\/\/[^\s<>()]+|www\.[a-zA-Z0-9-]+\.[a-zA-Z]{2,}[^\s<>()]*)/gi;
    while ((m = bareRe.exec(stripped)) !== null) {
      const raw = m[1].replace(/[.,;:!?]+$/, '');
      const url = normalizeUrl(raw);
      if (!url || extSeen.has(url)) continue;
      extSeen.add(url);
      external.push({ label: raw, url });
    }

    // 3. Internal [[Note]] wiki-links
    const lookup = buildWikiLookup(notes);
    const internal = [];
    const intSeen = new Set();
    const wikiRe = /\[\[([^\[\]|]+?)(?:\|([^\[\]]+?))?\]\]/g;
    while ((m = wikiRe.exec(text)) !== null) {
      const target = m[1].trim();
      const key = target.toLowerCase();
      if (!key || intSeen.has(key)) continue;
      intSeen.add(key);
      const matched = lookup.get(key);
      internal.push({
        label: (m[2] || target).trim(),
        target,
        noteId: matched ? matched.id : '',
        exists: Boolean(matched),
      });
    }

    return { external, internal };
  }

  function toggleTask(content, taskIndex, checked) {
    if (taskIndex < 0) return content;
    let idx = 0;
    return String(content || '').replace(
      /^([ \t]*(?:[-*+]|\d+\.)\s+\[)([ xX])(\]\s*.*)$/gm,
      (full, p1, _mark, p3) => {
        const cur = idx++;
        if (cur !== taskIndex) return full;
        return p1 + (checked ? 'x' : ' ') + p3;
      }
    );
  }

  function renderInline(raw, lookup, stash) {
    // 1. Escape everything first so raw HTML can never execute
    let s = escHtml(raw);

    // 2. Restore inline code literals (shielded from links/formatting)
    s = s.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code>${code}</code>`));

    // 3. Restore explicit safe inline tags (<u>, <mark>, <sub>, <sup>)
    s = s.replace(/&lt;(\/?(?:u|mark|sub|sup))&gt;/gi, (_m, tag) => {
      const mapped = SAFE_INLINE[tag.toLowerCase()];
      return mapped ? stash(mapped) : _m;
    });

    // 4. Internal wiki-links [[Target]] or [[Target|Label]]
    s = s.replace(/\[\[([^\[\]|]+?)(?:\|([^\[\]]+?))?\]\]/g, (_m, tgtRaw, aliasRaw) => {
      const unesc = (x) => x.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
      const target = unesc(tgtRaw).trim();
      const label = (aliasRaw ? unesc(aliasRaw) : target).trim();
      const matched = lookup.get(target.toLowerCase());
      if (matched) {
        return stash(
          `<a href="#" class="folio-wiki-link" data-note-id="${escHtml(matched.id)}" title="Open note: ${escHtml(matched.title)}">📄 ${escHtml(label)}</a>`
        );
      }
      return stash(
        `<a href="#" class="folio-wiki-link missing" data-missing-title="${escHtml(target)}" title="Create note: ${escHtml(target)}">+ ${escHtml(label)}</a>`
      );
    });

    // 5. Explicit Markdown links [label](url)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, urlRaw) => {
      const cleanUrl = normalizeUrl(urlRaw.replace(/&amp;/g, '&'));
      if (!cleanUrl) return label;
      return stash(`<a href="${escHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="folio-ext-link">${label}</a>`);
    });

    // 6. Bare URLs
    s = s.replace(/(https?:\/\/[^\s<>()]+|www\.[a-zA-Z0-9-]+\.[a-zA-Z]{2,}[^\s<>()]*)/gi, (match) => {
      const trimmed = match.replace(/[.,;:!?]+$/, '');
      const tail = match.slice(trimmed.length);
      const cleanUrl = normalizeUrl(trimmed.replace(/&amp;/g, '&'));
      if (!cleanUrl) return match;
      return stash(`<a href="${escHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer" class="folio-ext-link">${trimmed}</a>`) + tail;
    });

    // 7. Bold, italic, strikethrough
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1<em>$2</em>');

    return s;
  }

  function isTableSeparator(line) {
    return /^\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(line.trim());
  }

  function splitTableRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  }

  function render(markdown, notes) {
    const src = String(markdown || '');
    if (!src.trim()) {
      return '<p class="folio-muted"><em>Nothing to preview yet… Use the toolbar above to add headings, highlights, links, or checklists.</em></p>';
    }

    const lookup = buildWikiLookup(notes);
    const tokens = [];
    const stash = (html) => {
      const key = `\u0000T${tokens.length}\u0000`;
      tokens.push(html);
      return key;
    };

    const lines = src.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let taskIdx = 0;
    let i = 0;

    const inline = (t) => renderInline(t, lookup, stash);

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block ```lang
      const fence = line.match(/^```(\w*)\s*$/);
      if (fence) {
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        out.push(`<pre><code>${escHtml(codeLines.join('\n'))}</code></pre>`);
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^(?:---+|\*\*\*+|___+)\s*$/.test(line.trim())) {
        out.push('<hr />');
        i++;
        continue;
      }

      // Headings
      const h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        const lvl = h[1].length;
        out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);
        i++;
        continue;
      }

      // Table
      if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        let html = '<table><thead><tr>' + headers.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>';
        for (const row of rows) {
          html += '<tr>' + headers.map((_h, idx) => `<td>${inline(row[idx] || '')}</td>`).join('') + '</tr>';
        }
        html += '</tbody></table>';
        out.push(html);
        continue;
      }

      // Blockquote / Callout
      if (/^\s*>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push(`<blockquote>${qLines.map((q) => `<p>${inline(q)}</p>`).join('')}</blockquote>`);
        continue;
      }

      // Unordered / Task list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const itemRaw = lines[i].replace(/^\s*[-*+]\s+/, '');
          const tm = itemRaw.match(/^\[([ xX])\]\s*(.*)$/);
          if (tm) {
            const isChecked = tm[1].toLowerCase() === 'x';
            const checkedAttr = isChecked ? ' checked' : '';
            const cur = taskIdx++;
            items.push(
              `<li class="folio-task-item"><input type="checkbox"${checkedAttr} data-task-index="${cur}" class="folio-task-checkbox" /><span>${inline(tm[2])}</span></li>`
            );
          } else {
            items.push(`<li>${inline(itemRaw)}</li>`);
          }
          i++;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const itemRaw = lines[i].replace(/^\s*\d+\.\s+/, '');
          const tm = itemRaw.match(/^\[([ xX])\]\s*(.*)$/);
          if (tm) {
            const isChecked = tm[1].toLowerCase() === 'x';
            const checkedAttr = isChecked ? ' checked' : '';
            const cur = taskIdx++;
            items.push(
              `<li class="folio-task-item"><input type="checkbox"${checkedAttr} data-task-index="${cur}" class="folio-task-checkbox" /><span>${inline(tm[2])}</span></li>`
            );
          } else {
            items.push(`<li>${inline(itemRaw)}</li>`);
          }
          i++;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      // Paragraph (join consecutive plain lines with <br />)
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^```/.test(lines[i]) &&
        !/^#{1,6}\s+/.test(lines[i]) &&
        !/^(?:---+|\*\*\*+|___+)\s*$/.test(lines[i].trim()) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        pLines.push(inline(lines[i]));
        i++;
      }
      if (pLines.length) {
        out.push(`<p>${pLines.join('<br />')}</p>`);
      } else {
        i++;
      }
    }

    let html = out.join('\n');
    // Restore stashed tokens (may be nested 1 level)
    for (let pass = 0; pass < 3; pass++) {
      const next = html.replace(/\u0000T(\d+)\u0000/g, (_m, idx) => tokens[Number(idx)] || '');
      if (next === html) break;
      html = next;
    }
    return html;
  }

  return {
    TEMPLATES,
    escHtml,
    normalizeUrl,
    formatTemplate,
    extractLinks,
    toggleTask,
    render,
  };
})();
