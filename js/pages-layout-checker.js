document.addEventListener('DOMContentLoaded', () => {
  if (new URLSearchParams(window.location.search).get('embed') === '1') {
    document.body.classList.add('is-embedded');
  }
});

/* ===================================
   ORIGINAL CODE
   =================================== */

// Cloudflare Worker URL for fetching remote HTML.
// Replace with your deployed Worker URL.
const HTML_FETCHER_WORKER_URL = 'https://html-fetcher.budi-indra94.workers.dev';
const GOOGLE_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbw29ldtoG5eq2I0bmeF055VWaZ_Ejk59E1wMrhY2pSdWuEHTDRL3saPCR2BoAC6-nmP/exec';
const FETCHER_PROVIDER_KEY = 'edm_layout_checker_fetcher_provider';
const FETCHER_CUSTOM_URL_KEY = 'edm_layout_checker_fetcher_custom_url';

const FETCHER_PROVIDERS = {
  'google-apps-script': {
    label: 'Google Apps Script',
    buildUrl: (targetUrl) => `${GOOGLE_APPS_SCRIPT_URL}?url=${encodeURIComponent(targetUrl)}`
  },
  'cloudflare-worker': {
    label: 'Cloudflare Worker',
    buildUrl: (targetUrl) => `${HTML_FETCHER_WORKER_URL}?url=${encodeURIComponent(targetUrl)}`
  },
  'custom': {
    label: 'Custom URL',
    buildUrl: (targetUrl, _key, customBaseUrl) => {
      const base = customBaseUrl.trim();
      if (base.includes('?')) {
        const separator = base.endsWith('?') || base.endsWith('&') ? '' : '&';
        return `${base}${separator}url=${encodeURIComponent(targetUrl)}`;
      }
      return `${base}?url=${encodeURIComponent(targetUrl)}`;
    }
  }
};

// ---- Extracted scripts from inline <script> blocks ----
// Simple textarea for HTML content
  const htmlInput = document.getElementById('htmlInput');

const originalUrlInput = document.getElementById('originalUrlInput');
  const resetUrlBtn = document.getElementById('resetUrlBtn');
  const layoutStatus = document.getElementById('layoutStatus');
  const previewPlaceholder = document.getElementById('previewPlaceholder');
  const previewPanel = document.getElementById('previewPanel');
  const layoutPreviewFrame = document.getElementById('layoutPreviewFrame');
  const downloadBtn = document.getElementById('downloadBtn');
const downloadScreenshotBtn = document.getElementById('downloadScreenshotBtn');
const typoCheckerBtn = document.getElementById('typoCheckerBtn');
const typoCheckerModal = document.getElementById('typoCheckerModal');
const closeTypoCheckerBtn = document.getElementById('closeTypoCheckerBtn');
const typoCheckerResults = document.getElementById('typoCheckerResults');
  const openPreviewBtn = document.getElementById('openPreviewBtn');
  const manualPasteBtn = document.getElementById('manualPasteBtn');
const textModeBtn = document.getElementById('textModeBtn');
const fetcherProviderSelect = document.getElementById('fetcherProviderSelect');
const fetcherCustomUrlInput = document.getElementById('fetcherCustomUrlInput');
const fetcherCustomUrlRow = document.getElementById('fetcherCustomUrlRow');
const resetFetcherBtn = document.getElementById('resetFetcherBtn');
const highlightKrhredToggle = document.getElementById('highlightKrhredToggle');
  const progressContainer = document.getElementById('progressContainer');
  const progressText = document.getElementById('progressText');
  const stopBtn = document.getElementById('stopBtn');
  const fetchOverlay = document.getElementById('fetchOverlay');
  const fetchOverlayTitle = document.getElementById('fetchOverlayTitle');
  const fetchOverlayStatus = document.getElementById('fetchOverlayStatus');
  const fetchOverlayProvider = document.getElementById('fetchOverlayProvider');
  const fetchErrorOverlay = document.getElementById('fetchErrorOverlay');
  const fetchErrorTitle = document.getElementById('fetchErrorTitle');
  const fetchErrorMsg = document.getElementById('fetchErrorMsg');
  const fetchRetryBtn = document.getElementById('fetchRetryBtn');
  const krhredUnitsContainer = document.getElementById('krhredUnitsContainer');
  const resetKrhredBtn = document.getElementById('resetKrhredBtn');
  
  // AbortController for stopping operations
  let abortController = null;
  let currentOperation = null;
  let krhredPreviewTimer = null;
  let latestPreviewHtml = '';
  let latestPreviewSourceUrl = '';
  let html2canvasLoadPromise = null;
  const screenshotImageCache = new Map();

  const compatibilityChecks = [
    { name: 'Embedded CSS (<style> block)', pattern: /<style[\s>]/i, test: html => /<style[\s>]/i.test(html), level: 'warning', text: 'Meaning: the email keeps CSS rules inside a <style> block instead of directly on the HTML elements. Cause: some Outlook versions and email sanitizers remove, limit, or partially support CSS in the email head. Impact: widths, spacing, fonts, colors, or responsive rules may fall back or disappear. Fix: put critical styles inline on each table, cell, text, and CTA; keep only safe responsive overrides in <style>.' },
    { name: 'Positioned layout', pattern: /position\s*:\s*(fixed|absolute)/i, test: html => /position\s*:\s*(fixed|absolute)/i.test(html), level: 'error', text: 'Fixed/absolute positioning detected. Impact: Outlook Word rendering and narrow clients may misplace content. Fix: use table flow, padding, and margins.' },
    { name: 'Flexbox/Grid', pattern: /display\s*:\s*flex|display\s*:\s*grid/i, test: html => /display\s*:\s*flex|display\s*:\s*grid/i.test(html), level: 'warning', text: 'Flexbox/Grid detected. Impact: support is inconsistent, especially in Outlook desktop. Fix: use tables for critical email structure.' },
    { name: 'Image alt text', pattern: /<img(?![^>]+\balt=)/i, test: html => /<img(?![^>]+\balt=)/i.test(html), level: 'warning', text: 'Image without alt text detected. Impact: blocked images leave empty or inaccessible content. Fix: add meaningful alt text to every content image.' },
    { name: 'Anchor href', pattern: /<a(?![^>]+\bhref=)/i, test: html => /<a(?![^>]+\bhref=)/i.test(html), level: 'warning', text: 'Anchor without href detected. Impact: the CTA may look clickable but cannot navigate. Fix: add an explicit href.' },
    { name: 'Responsive CSS', pattern: /@media/i, test: html => /@media/i.test(html), level: 'good', text: 'Responsive media queries detected. Check the mobile preview and keep a usable desktop fallback.' },
    { name: 'Table structure', pattern: /<table/i, test: html => /<table/i.test(html), level: 'good', text: 'Table-based structure detected, generally safer for Outlook desktop.' }
  ];
  let latestCompatibilityResults = [];

  function formatAuditBytes(bytes) {
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
  }

  function runCompatibilityAudit(html) {
    const results = compatibilityChecks.filter(check => check.test(html)).map(check => ({
      ...check,
      line: getSourceLine(html, check.pattern),
      snippet: getMatchedSource(html, check.pattern)
    }));
    const styleCount = (html.match(/<style[\s>]/gi) || []).length;
    const embeddedCss = results.find(result => result.name === 'Embedded CSS');
    if (embeddedCss && styleCount > 1) embeddedCss.text = `Problem: ${styleCount} embedded <style> blocks detected. ${embeddedCss.text.replace('Embedded <style> block detected. ', '')}`;
    const parser = new DOMParser();
    const parsedDocument = parser.parseFromString(html, 'text/html');
    const walker = parsedDocument.createTreeWalker(parsedDocument.body, NodeFilter.SHOW_TEXT);
    const urlPattern = /(?:https?:\/\/|www\.)[^\s<>'"`]+/gi;
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('a, style, script, title')) continue;
      const match = node.nodeValue.match(urlPattern);
      if (match) results.push({ level: 'warning', name: 'Plain URL', line: getSourceLine(html, new RegExp(match[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')), snippet: match[0], text: `Problem: plain URL text detected. Impact: Gmail, Outlook, and Apple Mail may auto-link it differently. Fix: wrap it in an explicit <a href="..."> link.` });
    }
    results.push(...findAutoLinkRisks(parsedDocument, html));
    const bytes = new TextEncoder().encode(html).length;
    const inline = (html.match(/style\s*=\s*["'][^"']*["']/gi) || []).join('').length;
    const assets = html.match(/(?:src|href)\s*=\s*["'](https?:|cid:|data:)[^"']*["']/gi) || [];
    const sizeResult = bytes >= 102 * 1024
      ? { level: 'error', name: 'Gmail clipping', text: `Problem: HTML source is ${formatAuditBytes(bytes)}. Impact: Gmail may clip the message around the practical 102KB threshold. Fix: remove repeated markup and reduce inline CSS/content.` }
      : bytes >= 80 * 1024
        ? { level: 'warning', name: 'Gmail clipping', text: `Warning: HTML source is ${formatAuditBytes(bytes)}. Impact: it is approaching Gmail's practical 102KB clipping threshold. Fix: reduce markup and inline CSS before delivery.` }
        : { level: 'good', name: 'Gmail clipping', text: `Pass: HTML source is ${formatAuditBytes(bytes)}, below Gmail's practical 102KB clipping threshold.` };
    results.unshift(sizeResult);
    latestCompatibilityResults = results;
    const issueEl = globalThis.document.getElementById('lc-compat-issues');
    const warningEl = globalThis.document.getElementById('lc-compat-warnings');
    const sizeEl = globalThis.document.getElementById('lc-compat-size');
    const inlineEl = globalThis.document.getElementById('lc-compat-inline');
    const assetEl = globalThis.document.getElementById('lc-compat-assets');
    issueEl.textContent = results.filter(result => result.level === 'error').length;
    warningEl.textContent = results.filter(result => result.level === 'warning').length;
    sizeEl.textContent = formatAuditBytes(bytes);
    inlineEl.textContent = formatAuditBytes(inline);
    assetEl.textContent = assets.length;
    updateCompatibilityModal();
  }

  function findAutoLinkRisks(parsedDocument, html) {
    const patterns = [
      { type: 'email', regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, suggestion: 'Use <a href="mailto:address@example.com">...</a>.' },
      { type: 'phone', regex: /(?:\+?\d[\d ()-]{7,}\d)/g, suggestion: 'Use <a href="tel:+6281234567890">...</a>.' },
      { type: 'date', regex: /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/gi, suggestion: 'Keep important dates explicit in accessible text and verify client auto-link behavior.' },
      { type: 'address', regex: /\b(?:Jl\.?|Jalan|Street|St\.?|Road|Rd\.)\s+[^\n,]{3,}(?:,\s*[^\n]+)?/gi, suggestion: 'Keep the address in accessible text and wrap it in an explicit map/location link if it should be clickable.' }
    ];
    const risks = [];
    const walker = parsedDocument.createTreeWalker(parsedDocument.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('a, style, script, title')) continue;
      for (const pattern of patterns) {
        const match = node.nodeValue.match(pattern.regex);
        if (!match) continue;
        const line = getSourceLine(html, new RegExp(match[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
        risks.push({ level: 'warning', name: `Auto-link: ${pattern.type}`, line, snippet: match[0], text: `Impact: Apple Mail, Gmail, or Outlook may detect and style it differently. Fix: ${pattern.suggestion}` });
      }
    }
    return risks;
  }

  function getSourceLine(html, pattern) {
    const match = String(html).match(pattern);
    if (!match || match.index == null) return 'unknown';
    return String(html.slice(0, match.index).split('\n').length);
  }

  function getMatchedSource(html, pattern) {
    const match = String(html).match(pattern);
    if (!match) return 'matching source';
    return match[0].replace(/\s+/g, ' ').slice(0, 100);
  }

  function updateCompatibilityModal() {
    const modalList = document.getElementById('lc-compat-modal-list');
    if (!modalList) return;
    modalList.innerHTML = latestCompatibilityResults.map((result, index) => renderCompatibilityResult(result, index)).join('');
  }

  function renderCompatibilityResult(result, index = 0) {
    return `
      <li class="is-${result.level}">
        <strong>${index + 1}. ${escapeAuditText(result.name || 'Compatibility check')}</strong>
        ${result.line ? `<code>Line ${result.line}</code><code>Matched: ${escapeAuditText(result.snippet)}</code>` : ''}
        <span>${escapeAuditText(result.text)}</span>
      </li>`;
  }

  function escapeAuditText(value) {
    return String(value || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function setLayoutStatus(state, text) {
    if (!layoutStatus) return;
    layoutStatus.dataset.state = state;
    layoutStatus.textContent = text;
  }

  function getPreviewBaseHref(url) {
    if (!url) return '';
    try {
      const parsed = new URL(url);
      return parsed.origin + parsed.pathname.replace(/\/[^\/]*$/, '/');
    } catch {
      return '';
    }
  }

  function preparePreviewHtml(html, sourceUrl = '') {
    if (!html) return '';
    const baseHref = getPreviewBaseHref(sourceUrl);
    const baseTag = baseHref ? `<base href="${baseHref}">` : '';
    const highlightStyle = `<style>
      .edm-krhred-highlight {
        padding: 1px 3px !important;
        color: inherit !important;
        background: #fff3a3 !important;
        outline: 1px solid #f18c8e !important;
        box-decoration-break: clone;
        -webkit-box-decoration-break: clone;
      }
    </style>`;
    if (/<head[^>]*>/i.test(html)) {
      return html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}${highlightStyle}`);
    }
    return `${baseTag}${highlightStyle}${html}`;
  }

  function renderPreview(html, statusText = 'Preview ready', sourceUrl = '') {
    if (!layoutPreviewFrame) return;
    latestPreviewHtml = html || '';
    latestPreviewSourceUrl = sourceUrl || '';
    layoutPreviewFrame.srcdoc = preparePreviewHtml(latestPreviewHtml, latestPreviewSourceUrl);
    const widthValue = document.getElementById('lc-preview-width')?.value || 'full';
    layoutPreviewFrame.style.width = widthValue === 'full' ? '100%' : `${Math.min(Number(widthValue), 768)}px`;
    if (previewPlaceholder) {
      previewPlaceholder.style.display = html ? 'none' : 'flex';
    }
    updatePreviewActions();
    if (html) runCompatibilityAudit(html);
    setLayoutStatus(html ? 'ready' : 'empty', html ? statusText : 'No layout loaded');
  }

  document.getElementById('lc-client-profile')?.addEventListener('change', () => {
    if (latestPreviewHtml) renderPreview(latestPreviewHtml, 'Preview ready', latestPreviewSourceUrl);
  });
  document.getElementById('lc-preview-width')?.addEventListener('change', () => {
    const value = document.getElementById('lc-preview-width').value;
    if (!layoutPreviewFrame) return;
    layoutPreviewFrame.style.width = value === 'full' ? '100%' : `${Math.min(Number(value), 768)}px`;
  });
  const compatibilityModal = document.getElementById('lc-compat-modal');
  const compatibilityModalList = document.getElementById('lc-compat-modal-list');
  const openCompatibilityModal = (level) => {
    if (!compatibilityModal || !compatibilityModalList) return;
    const filtered = latestCompatibilityResults.filter(result => level === 'all' || result.level === level);
    compatibilityModalList.innerHTML = filtered.length
      ? filtered.map((result, index) => renderCompatibilityResult(result, index)).join('')
      : '<li class="is-good">No matching audit details.</li>';
    compatibilityModal.showModal();
  };
  document.getElementById('lc-compat-issues-button')?.addEventListener('click', () => openCompatibilityModal('error'));
  document.getElementById('lc-compat-warnings-button')?.addEventListener('click', () => openCompatibilityModal('warning'));
  document.getElementById('lc-compat-modal-close')?.addEventListener('click', () => compatibilityModal?.close());

  function updatePreviewActions() {
    const hasPreview = Boolean(latestPreviewHtml && latestPreviewHtml.trim());
    if (openPreviewBtn) openPreviewBtn.disabled = !hasPreview;
    if (downloadScreenshotBtn) downloadScreenshotBtn.disabled = !hasPreview;
    if (typoCheckerBtn) typoCheckerBtn.disabled = !hasPreview;
  }

  function renderTypoResults() {
    const results = window.BetaTypoEngine?.scanHtml?.(latestPreviewHtml) || [];
    if (!typoCheckerResults) return;
    if (!results.length) {
      typoCheckerResults.innerHTML = '<div class="lc-typo-empty"><i class="fa-solid fa-circle-check"></i><strong>No possible typos found.</strong><span>Only visible HTML text and text-related attributes were scanned. Images are not scanned.</span></div>';
    } else {
      typoCheckerResults.innerHTML = `
        <p class="lc-typo-summary"><strong>${results.length}</strong> possible typo${results.length === 1 ? '' : 's'} found</p>
        <div class="lc-typo-list">
          ${results.map((item) => `
            <div class="lc-typo-item">
              <code>${escapeHtml(item.word)}</code>
              <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
              <strong>${escapeHtml(item.suggestion)}</strong>
              <span>${escapeHtml(item.type)}</span>
            </div>
          `).join('')}
        </div>
        <p class="lc-typo-note">Image text is not included in this scan.</p>
      `;
    }
    typoCheckerModal?.showModal();
  }

  typoCheckerBtn?.addEventListener('click', renderTypoResults);
  closeTypoCheckerBtn?.addEventListener('click', () => typoCheckerModal?.close());
  typoCheckerModal?.addEventListener('click', (event) => {
    if (event.target === typoCheckerModal) typoCheckerModal.close();
  });

  function getPreviewDocument() {
    return layoutPreviewFrame?.contentDocument || layoutPreviewFrame?.contentWindow?.document || null;
  }

  function getPreviewFileBaseName() {
    const fallback = 'layout-preview';
    const source = (originalUrlInput?.value || latestPreviewSourceUrl || '').trim();
    if (!source) return fallback;
    try {
      const name = new URL(source).pathname.split('/').pop() || fallback;
      return name.replace(/\.(html?|php|aspx?)$/i, '') || fallback;
    } catch {
      return fallback;
    }
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openPreviewInNewTab() {
    if (!latestPreviewHtml.trim()) {
      setLayoutStatus('error', 'Apply or load a layout before opening preview');
      return;
    }
    const blob = new Blob([preparePreviewHtml(latestPreviewHtml, latestPreviewSourceUrl)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function loadHtml2Canvas() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (html2canvasLoadPromise) return html2canvasLoadPromise;
    html2canvasLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '../vendor/html2canvas/1.4.1/html2canvas.min.js';
      script.async = true;
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => reject(new Error('Unable to load screenshot library'));
      document.head.appendChild(script);
    });
    return html2canvasLoadPromise;
  }

  function waitForDocumentImages(documentRef, timeoutMs = 5000) {
    const images = Array.from(documentRef?.images || []);
    if (!images.length) return Promise.resolve();

    return new Promise((resolve) => {
      let settled = false;
      let remaining = images.filter(image => !image.complete).length;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const done = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
      };

      if (!remaining) {
        finish();
        return;
      }

      images.forEach((image) => {
        if (image.complete) return;
        image.addEventListener('load', done, { once: true });
        image.addEventListener('error', done, { once: true });
      });
      window.setTimeout(finish, timeoutMs);
    });
  }

  function readBlobAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Unable to read image'));
      reader.readAsDataURL(blob);
    });
  }

  function resolvePreviewAssetUrl(url, documentRef) {
    if (!url || /^(data:|blob:|about:|#)/i.test(url)) return '';
    try {
      return new URL(url, latestPreviewSourceUrl || documentRef?.baseURI || window.location.href).href;
    } catch {
      return '';
    }
  }

  function getImageFetchAttempts(url) {
    const attempts = [{ url, via: 'direct' }];
    if (window.EDM_PRIVACY?.get?.('proxyFallbacks') === false) return attempts;

    const cleanUrl = url.replace(/^https?:\/\//, '');
    return [
      ...attempts,
      { url: `https://images.weserv.nl/?url=${encodeURIComponent(cleanUrl)}`, via: 'Weserv Image' },
      { url: `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`, via: 'AllOrigins Raw' },
      { url: `https://corsproxy.io/?${encodeURIComponent(url)}`, via: 'CorsProxy' },
      { url: `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`, via: 'CodeTabs' }
    ];
  }

  async function fetchImageAsDataUrl(url) {
    if (!url) return '';
    if (screenshotImageCache.has(url)) return screenshotImageCache.get(url);
    if (window.EDM_PRIVACY?.get?.('externalChecks') === false) return '';

    const controllers = [];
    const fetchAttempt = async (attempt) => {
      const controller = new AbortController();
      controllers.push(controller);
      const timeoutId = window.setTimeout(() => controller.abort(), 7000);
      try {
        const response = await fetch(attempt.url, {
          signal: controller.signal,
          mode: 'cors',
          credentials: 'omit',
          headers: { Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' }
        });
        if (!response.ok) throw new Error(`${attempt.via} HTTP ${response.status}`);
        const blob = await response.blob();
        if (!blob || !blob.size) throw new Error(`${attempt.via} returned an empty image`);
        return await readBlobAsDataUrl(blob);
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      const dataUrl = await Promise.any(getImageFetchAttempts(url).map(fetchAttempt));
      screenshotImageCache.set(url, dataUrl);
      return dataUrl;
    } catch (error) {
      console.warn('Unable to prepare image for screenshot:', url, error);
      screenshotImageCache.set(url, '');
      return '';
    } finally {
      controllers.forEach(controller => controller.abort());
    }
  }

  async function runLimited(items, limit, worker) {
    const queue = [...items];
    const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) {
        const item = queue.shift();
        await worker(item);
      }
    });
    await Promise.all(workers);
  }

  function collectScreenshotImageTasks(documentRef) {
    const tasks = [];
    const addTask = (element, attribute, rawUrl) => {
      const url = resolvePreviewAssetUrl(rawUrl, documentRef);
      if (!url) return;
      tasks.push({ element, attribute, rawUrl, url });
    };

    Array.from(documentRef.images || []).forEach((image) => {
      addTask(image, 'src', image.getAttribute('src') || image.currentSrc || image.src);
    });

    Array.from(documentRef.querySelectorAll('[background]')).forEach((element) => {
      addTask(element, 'background', element.getAttribute('background'));
    });

    Array.from(documentRef.querySelectorAll('[style*="url("]')).forEach((element) => {
      const styleValue = element.getAttribute('style') || '';
      const matches = styleValue.matchAll(/url\((['"]?)(.*?)\1\)/gi);
      for (const match of matches) {
        addTask(element, 'style', match[2]);
      }
    });

    return tasks;
  }

  async function preparePreviewImagesForScreenshot(documentRef) {
    const tasks = collectScreenshotImageTasks(documentRef);
    if (!tasks.length) return { total: 0, converted: 0 };

    let completed = 0;
    let converted = 0;
    const styleDataUrls = new Map();

    await runLimited(tasks, 6, async (task) => {
      const dataUrl = await fetchImageAsDataUrl(task.url);
      completed += 1;
      setLayoutStatus('loading', `Preparing screenshot images ${completed}/${tasks.length}`);
      if (!dataUrl) return;
      converted += 1;

      if (task.attribute === 'src') {
        task.element.removeAttribute('srcset');
        task.element.removeAttribute('sizes');
        task.element.crossOrigin = 'anonymous';
        task.element.src = dataUrl;
        return;
      }

      if (task.attribute === 'background') {
        task.element.setAttribute('background', dataUrl);
        return;
      }

      if (!styleDataUrls.has(task.element)) styleDataUrls.set(task.element, []);
      styleDataUrls.get(task.element).push([task.rawUrl, dataUrl]);
    });

    styleDataUrls.forEach((replacements, element) => {
      let styleValue = element.getAttribute('style') || '';
      replacements.forEach(([rawUrl, dataUrl]) => {
        const escaped = rawUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        styleValue = styleValue.replace(new RegExp(escaped, 'g'), dataUrl);
      });
      element.setAttribute('style', styleValue);
    });

    await waitForDocumentImages(documentRef, 8000);
    return { total: tasks.length, converted };
  }

  async function downloadPreviewScreenshot() {
    if (!latestPreviewHtml.trim()) {
      setLayoutStatus('error', 'Apply or load a layout before downloading screenshot');
      return;
    }

    try {
      if (downloadScreenshotBtn) {
        downloadScreenshotBtn.disabled = true;
        downloadScreenshotBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Capturing';
      }
      setLayoutStatus('loading', 'Capturing visible preview');
      setLayoutView('preview');
      const previewDocument = getPreviewDocument();
      await waitForDocumentImages(previewDocument);
      if (!previewDocument?.documentElement) throw new Error('Preview is not ready yet');
      const imageResult = await preparePreviewImagesForScreenshot(previewDocument);
      const target = previewDocument.body || previewDocument.documentElement;
      if (!target) throw new Error('Preview is not ready yet');
      const html2canvas = await loadHtml2Canvas();
      const originalHeight = layoutPreviewFrame.style.height;
      const originalOverflow = layoutPreviewFrame.style.overflow;
      layoutPreviewFrame.style.height = `${target.scrollHeight}px`;
      layoutPreviewFrame.style.overflow = 'visible';
      await new Promise(r => setTimeout(r, 100));
      let canvas;
      try {
        canvas = await html2canvas(target, {
          backgroundColor: '#ffffff',
          scale: Math.min(2, window.devicePixelRatio || 1),
          useCORS: true,
          allowTaint: false,
          logging: false,
          imageTimeout: 12000,
          windowWidth: target.scrollWidth,
          windowHeight: target.scrollHeight,
        });
      } finally {
        layoutPreviewFrame.style.height = originalHeight;
        layoutPreviewFrame.style.overflow = originalOverflow;
      }
      canvas.toBlob((blob) => {
        if (!blob) {
          setLayoutStatus('error', 'Screenshot could not be created');
          return;
        }
        downloadBlob(blob, `${getPreviewFileBaseName()}-screenshot.png`);
        const suffix = imageResult.total
          ? ` (${imageResult.converted}/${imageResult.total} images embedded)`
          : '';
        setLayoutStatus('ready', `Screenshot downloaded${suffix}`);
      }, 'image/png');
    } catch (error) {
      console.error('Unable to capture layout screenshot.', error);
      setLayoutStatus('error', 'Screenshot failed. Try again after the preview finishes loading.');
    } finally {
      if (downloadScreenshotBtn) {
        downloadScreenshotBtn.innerHTML = '<i class="fa-solid fa-download"></i> Screenshot';
        updatePreviewActions();
      }
    }
  }

  function setLayoutView(view) {
    // Simplified: preview is always shown, placeholder toggled by renderPreview
  }
  if (openPreviewBtn) openPreviewBtn.addEventListener('click', openPreviewInNewTab);
  if (downloadScreenshotBtn) downloadScreenshotBtn.addEventListener('click', downloadPreviewScreenshot);

  // Progress indicator functions
  function showProgress(text, operation) {
    progressText.textContent = text;
    progressContainer.classList.remove('hidden');
    currentOperation = operation;
    abortController = new AbortController();
    setLayoutStatus('loading', text);
  }

  function hideProgress() {
    progressContainer.classList.add('hidden');
    currentOperation = null;
    abortController = null;
    const hasContent = htmlInput.value.trim().length > 0;
    setLayoutStatus(hasContent ? 'ready' : 'empty', hasContent ? 'Layout ready' : 'No layout loaded');
  }

  function showLoadingOverlay(fetcherName = 'Google Apps Script') {
    hideErrorOverlay();
    if (fetchOverlayTitle) fetchOverlayTitle.textContent = 'Checking...';
    if (fetchOverlayStatus) fetchOverlayStatus.textContent = 'Fetching website';
    if (fetchOverlayProvider) fetchOverlayProvider.textContent = fetcherName;
    if (fetchOverlay) fetchOverlay.classList.remove('hidden');
    // Animate status text
    setTimeout(() => { if (fetchOverlayStatus) fetchOverlayStatus.textContent = 'Analyzing layout'; }, 1500);
  }

  function hideLoadingOverlay() {
    if (fetchOverlay) fetchOverlay.classList.add('hidden');
  }

  function showErrorOverlay(title = 'Failed to fetch', msg = 'Please try again') {
    if (fetchErrorTitle) fetchErrorTitle.textContent = title;
    if (fetchErrorMsg) fetchErrorMsg.textContent = msg;
    if (fetchErrorOverlay) fetchErrorOverlay.classList.remove('hidden');
  }

  function hideErrorOverlay() {
    if (fetchErrorOverlay) fetchErrorOverlay.classList.add('hidden');
  }

  // Stop button functionality
  stopBtn.addEventListener('click', () => {
    if (abortController) {
      abortController.abort();
      ('Operation stopped', void 0);
      hideProgress();
      hideLoadingOverlay();
      hideErrorOverlay();
      originalUrlInput.disabled = false;
      resetUrlBtn.innerHTML = '<i class="fa-solid fa-rotate-left"></i>';
      resetUrlBtn.title = 'Reset URL';
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Load URL';
    }
  });

  // Retry button
  if (fetchRetryBtn) {
    fetchRetryBtn.addEventListener('click', () => {
      hideErrorOverlay();
      downloadBtn.click();
    });
  }

  // Helper function to validate URL
  function isValidUrl(url) {
    try {
      new URL(url);
      return true;
    } catch (error) {
      return false;
    }
  }

  function getKrhredInputs() {
    return krhredUnitsContainer.querySelectorAll('input[id^="krhred_unit_"]');
  }

  function bindReplaceOnFocus(field) {
    if (!field || field.dataset.replaceOnFocus === 'true') return;
    field.dataset.replaceOnFocus = 'true';
    let preserveInitialSelection = false;
    field.addEventListener('mousedown', () => {
      preserveInitialSelection = document.activeElement !== field;
    });
    field.addEventListener('focus', () => {
      if (field.value) field.select();
    });
    field.addEventListener('mouseup', (event) => {
      if (preserveInitialSelection
        && document.activeElement === field
        && field.value
        && field.selectionStart === 0
        && field.selectionEnd === field.value.length) {
        event.preventDefault();
      }
      preserveInitialSelection = false;
    });
  }

  function updateKrhredInputFeedback(input) {
    const length = input.value.trim().length;
    if (length > 60) {
      input.style.backgroundColor = 'red';
    } else if (length > 0) {
      input.style.backgroundColor = 'lightgreen';
    } else {
      input.style.backgroundColor = '';
    }
  }

  function bindKrhredInput(input) {
    if (!input || input.dataset.bound === 'true') return;
    input.dataset.bound = 'true';
    bindReplaceOnFocus(input);
    input.addEventListener('input', () => {
      updateKrhredInputFeedback(input);
      if (subjectOutput) {
        const { values } = collectKrhredValues();
        subjectOutput.value = replaceKrhredPlaceholders(subjectInput.value, values, false);
      }
      if (!previewPanel || previewPanel.hidden || !htmlInput.value.trim()) return;
      clearTimeout(krhredPreviewTimer);
      krhredPreviewTimer = setTimeout(() => {
        renderLayoutWithKrhredValues();
      }, 180);
    });
  }

  function ensureKrhredInput(unitNumber) {
    const cleanNumber = String(unitNumber).replace(/\D/g, '');
    if (!cleanNumber) return null;

    const existing = document.getElementById(`krhred_unit_${cleanNumber}`);
    if (existing) {
      bindKrhredInput(existing);
      return existing;
    }

    const inputGrid = krhredUnitsContainer.querySelector('#inputGrid');
    if (!inputGrid) return null;

    const div = document.createElement('div');
    const input = document.createElement('input');
    input.type = 'text';
    input.id = `krhred_unit_${cleanNumber}`;
    input.name = `krhred_unit_${cleanNumber}`;
    input.placeholder = cleanNumber;
    input.className = 'lc-input-field';
    div.appendChild(input);

    const existingWrappers = [...inputGrid.querySelectorAll('div')];
    const newNumber = Number(cleanNumber);
    const insertBefore = existingWrappers.find(wrapper => {
      const wrapperInput = wrapper.querySelector('input[id^="krhred_unit_"]');
      if (!wrapperInput) return false;
      return Number(wrapperInput.id.replace('krhred_unit_', '')) > newNumber;
    });

    if (insertBefore) {
      inputGrid.insertBefore(div, insertBefore);
    } else {
      inputGrid.appendChild(div);
    }

    bindKrhredInput(input);
    return input;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function collectKrhredValues() {
    const values = {};
    let hasValue = false;

    getKrhredInputs().forEach(input => {
      const unit = `KRHRED_Unit_${input.id.replace('krhred_unit_', '')}`;
      const value = input.value ? input.value.trim() : '';
      values[unit] = value;
      if (value) hasValue = true;
    });

    return { values, hasValue };
  }

  function replaceKrhredPlaceholders(html, values, shouldHighlight) {
    const source = String(html || '');
    let insideTag = false;
    let quote = '';
    let output = '';

    for (let index = 0; index < source.length;) {
      const placeholder = source.slice(index).match(
        /^<%\s*\[\s*KRHRED(?:_Unit)?_(\d+)\s*\]\s*\|?\s*%>/i
      );

      if (placeholder) {
        const unit = `KRHRED_Unit_${placeholder[1]}`;
        const value = Object.prototype.hasOwnProperty.call(values, unit) ? values[unit] : '';
        output += String(value).trim() === ''
          ? ''
          : shouldHighlight && !insideTag
            ? `<mark class="edm-krhred-highlight" title="${unit}">${value}</mark>`
            : value;
        index += placeholder[0].length;
        continue;
      }

      const character = source[index];
      output += character;
      if (insideTag && quote) {
        if (character === quote) quote = '';
      } else if (insideTag && (character === '"' || character === "'")) {
        quote = character;
      } else if (!insideTag && character === '<' && /[a-z!/]/i.test(source[index + 1] || '')) {
        insideTag = true;
      } else if (insideTag && character === '>') {
        insideTag = false;
      }
      index += 1;
    }

    return output;
  }

  function renderLayoutWithKrhredValues() {
    const content = htmlInput.value;
    ('Editor content length:', content.length, void 0);
    ('Editor content preview:', content.substring(0, 200), void 0);
    
    const { values, hasValue } = collectKrhredValues();
    const shouldHighlight = Boolean(highlightKrhredToggle && highlightKrhredToggle.checked);
    const processedValues = replaceKrhredPlaceholders(
      content,
      values,
      shouldHighlight
    );
    
    ('Has valid KRHRED:', hasValue, void 0);
    
    if (!hasValue) {
      ('No KRHRED values to apply. Please fill in KRHRED values first.', void 0);
      return false;
    }
    
    // Fix image URLs to absolute URLs if original URL is provided
    const originalUrlValue = document.getElementById('originalUrlInput').value.trim();
    ('Original URL:', originalUrlValue, void 0);
    
    // Convert relative image URLs to absolute URLs
    let processedContent = processedValues;
    if (originalUrlValue) {
      try {
        const baseUrl = new URL(originalUrlValue);
        const baseUrlString = baseUrl.origin + baseUrl.pathname.replace(/\/[^\/]*$/, '/');
        
        // Convert relative URLs to absolute
        processedContent = processedValues.replace(/src="(?!https?:\/\/)([^"]+)"/g, (match, p1) => {
          const relativePath = p1.replace(/"/g, '');
          // Don't convert if already absolute, data URL, or protocol-relative
          if (relativePath.startsWith('data:') || relativePath.startsWith('//')) {
            return match;
          }
          return `src="${baseUrlString}${relativePath}"`;
        });
        ('Processed content with absolute URLs', void 0);
      } catch (e) {
        console.error('Error processing URLs:', e);
        processedContent = processedValues; // Fallback to original content
      }
    }
    
    renderPreview(processedContent, shouldHighlight ? 'Preview ready - KRHRED highlighted' : 'Preview ready', originalUrlValue);
    setLayoutView('preview');

    ('Layout checked successfully! Preview updated.', void 0);
    return true;
  }

  if (highlightKrhredToggle) {
    highlightKrhredToggle.addEventListener('change', () => {
      if (!previewPanel || previewPanel.hidden || !htmlInput.value.trim()) return;
      renderLayoutWithKrhredValues();
    });
  }

  // Input color feedback for existing inputs
  const existingInputs = getKrhredInputs();
  existingInputs.forEach(input => {
    bindKrhredInput(input);
  });

  // Show/hide download button based on URL input
  originalUrlInput.addEventListener('input', () => {
    if (originalUrlInput.value.trim()) {
      downloadBtn.style.display = 'flex';
      manualPasteBtn.style.display = 'flex';
      textModeBtn.style.display = 'flex';
      // Auto-trigger download after a short delay if URL looks valid
      const url = originalUrlInput.value.trim();
      if (isValidUrl(url)) {
        setTimeout(() => {
          if (originalUrlInput.value.trim() === url) {
            downloadBtn.click();
          }
        }, 0);
      }
    } else {
      downloadBtn.style.display = 'none';
      manualPasteBtn.style.display = 'none';
      textModeBtn.style.display = 'none';
    }
  });

  // Manual paste button functionality
  manualPasteBtn.addEventListener('click', () => {
    const url = originalUrlInput.value.trim();
    if (!url) {
      ('Please enter a URL first.', void 0);
      return;
    }
    
    // Show progress
    showProgress('Opening page in new tab...', 'open-tab');
    
    // Open URL in new tab after a short delay
    setTimeout(() => {
      window.open(url, '_blank');
      localStorage.setItem('layoutCheckerURL', url);
      ('Page opened in new tab. Please copy source code (Ctrl+U or Right-click → View Page Source) and paste it here.', void 0);
      setTimeout(() => {
        hideProgress();
      }, 1000);
    }, 500);
  });

  // Text mode button functionality
  textModeBtn.addEventListener('click', async () => {
    const url = originalUrlInput.value.trim();
    if (!url) {
      ('Please enter a URL first.', void 0);
      return;
    }
    
    // Show progress
    showProgress('Fetching as plain text...', 'fetch-text');
    
    try {
      if (window.EDM_PRIVACY?.get?.('externalChecks') === false) {
        throw new Error('External URL checks are disabled in Documentation privacy settings.');
      }

      const response = await fetch(url, {
        headers: {
          'Accept': 'text/plain,text/html,*/*;q=0.8'
        },
        signal: abortController.signal
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch');
      }
      
      const content = await response.text();
      
      if (content && content.includes('<html')) {
        htmlInput.value = content;
        ('Content loaded successfully!', void 0);
        generateKrhredColumns(content);
      } else {
        ('Unable to fetch content as plain text. Please use Manual Paste option.', void 0);
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        ('Fetch cancelled', void 0);
      } else {
        ('Failed to fetch content. Please use Manual Paste option.', void 0);
      }
    } finally {
      hideProgress();
    }
  });

  // Helper function to validate URL
  function isValidUrl(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  // Function to detect krhred_unit_xx in HTML and generate columns
  function generateKrhredColumns(htmlContent, showNotification = true) {
    // DEBUG: Log function start
    ('=== generateKrhredColumns START ===', void 0);
    ('HTML content length:', htmlContent.length, void 0);
    ('HTML content preview:', htmlContent.substring(0, 200) + '...', void 0);
    
    // Find all krhred_unit_xx patterns in HTML
    const regex = /<%\[KRHRED_Unit_(\d+)\]\|%>/g;
    const matches = [];
    let match;
    
    while ((match = regex.exec(htmlContent)) !== null) {
      const unitNumber = parseInt(match[1], 10);
      if (!matches.includes(unitNumber)) {
        matches.push(unitNumber);
      }
    }
    
    // DEBUG: Log regex matches
    ('Regex matches found:', matches, void 0);
    ('Matches sorted:', matches.sort((a, b) => a - b), void 0);
    
    // Sort matches
    matches.sort((a, b) => a - b);
    
    // Get input grid container
    const inputGrid = krhredUnitsContainer.querySelector('#inputGrid');
    if (!inputGrid) {
      ('ERROR: inputGrid not found!', void 0);
      return;
    }
    
    // DEBUG: Log grid container
    ('Input grid container found:', inputGrid, void 0);
    
    // Get existing krhred inputs (don't clear them)
    const currentInputs = krhredUnitsContainer.querySelectorAll('input[id^="krhred_unit_"]');
    const existingNumbers = Array.from(currentInputs).map(input => 
      parseInt(input.id.replace('krhred_unit_', ''), 10)
    );
    
    // DEBUG: Log existing inputs
    ('Existing inputs found:', existingNumbers, void 0);
    ('Existing input elements:', currentInputs.length, void 0);
    
    // Remove units that are not in the HTML (including default units if not in HTML)
    currentInputs.forEach(input => {
      const unitNumber = parseInt(input.id.replace('krhred_unit_', ''), 10);
      if (!matches.includes(unitNumber)) {
        (`Removing unit ${unitNumber} - not in HTML`, void 0);
        input.parentElement.remove();
      }
    });
    
    // Add new units that are in HTML but don't exist
    matches.forEach((unitNumber, index) => {
      if (!existingNumbers.includes(unitNumber)) {
        // DEBUG: Log each unit creation
        (`Creating unit ${unitNumber} at index ${index}`, void 0);
        
        // Calculate position for 4x2 grid (8 units per row)
        const rowPosition = Math.floor(index / 8); // Which row (0-indexed)
        const columnPosition = index % 8; // Which position in row (0-7)
        const gridColumn = Math.floor(columnPosition / 2); // Which column (0-3)
        const gridRow = Math.floor(columnPosition / 2); // Which row in column (0-1)
        
        // DEBUG: Log positioning calculation
        (`Unit ${unitNumber}: rowPosition=${rowPosition}, columnPosition=${columnPosition}, gridColumn=${gridColumn}, gridRow=${gridRow}`, void 0);
        
        // Create new input
        const div = document.createElement('div');
        div.style.display = 'flex';
        div.style.flexDirection = 'column';
        div.style.alignItems = 'flex-start';
        
        const input = document.createElement('input');
        input.type = 'text';
        input.id = `krhred_unit_${unitNumber}`;
        input.name = `krhred_unit_${unitNumber}`;
        input.placeholder = unitNumber.toString();
        input.className = 'lc-input-field';
        div.appendChild(input);
        inputGrid.appendChild(div);
        
        // Add input color feedback
        input.addEventListener('input', () => {
          const length = input.value.trim().length;
          if (length > 60) {
            input.style.backgroundColor = 'red';
          } else if (length > 0) {
            input.style.backgroundColor = 'lightgreen';
          } else {
            input.style.backgroundColor = '';
          }
        });
        
        // Add auto-save event listener
        input.addEventListener('input', () => {});
      } else {
        // DEBUG: Log skipped units
        (`Skipping unit ${unitNumber} - already exists`, void 0);
      }
    });
    
    // DEBUG: Log final state
    const finalInputs = krhredUnitsContainer.querySelectorAll('input[id^="krhred_unit_"]');
    ('Final input count:', finalInputs.length, void 0);
    ('=== generateKrhredColumns END ===', void 0);
    
    // Show combined toast notification for HTML fetch and KRHRED units found
    if (showNotification) {
      if (matches.length > 0) {
        (`Generated ${matches.length} krhred_unit columns:`, matches, void 0);
        (`HTML fetched! Found ${matches.length} KRHRED units: ${matches.join(', ')}`, void 0);
      } else {
        ('HTML fetched! No KRHRED units found. Showing default layout.', void 0);
      }
    }
  }

  // Download and auto-paste HTML source code
  downloadBtn.addEventListener('click', async () => {
    const url = originalUrlInput.value.trim();
    if (!url) {
      ('Please enter a URL first.', void 0);
      return;
    }

    try {
      // Get fetcher provider name
      const fetcherName = fetcherProviderSelect?.options[fetcherProviderSelect.selectedIndex]?.text || 'Google Apps Script';

      // Show loading overlay in preview panel
      showLoadingOverlay(fetcherName);
      abortController?.abort();
      abortController = new AbortController();

      // Disable URL input and change reset to stop
      originalUrlInput.disabled = true;
      resetUrlBtn.innerHTML = '<i class="fa-solid fa-stop"></i>';
      resetUrlBtn.title = 'Stop fetching';

      // Disable button during fetch
      downloadBtn.disabled = true;
      downloadBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="margin-right: 4px; animation: spin 1s linear infinite;"><path d="M12,4V2A10,10 0 0,0 2,12H4A8,8 0 0,1 12,4Z"/></svg>Fetching...';

      const result = await fetchRemoteHtmlFast(url);
      htmlInput.value = result.html;
      renderPreview(result.html, `Layout loaded via ${result.via}`, url);
      setLayoutView('preview');
      generateKrhredColumns(result.html);

    } catch (error) {
      console.error('Error fetching HTML:', error);
      if (error.name === 'AbortError' || error.message === 'signal is aborted without reason') {
        showErrorOverlay('Fetch cancelled', 'The request was stopped. Press Load URL to try again.');
      } else {
        showErrorOverlay('Failed to fetch', error.message || 'Please try again');
      }
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Load URL';
      originalUrlInput.disabled = false;
      resetUrlBtn.innerHTML = '<i class="fa-solid fa-rotate-left"></i>';
      resetUrlBtn.title = 'Reset URL';
      hideLoadingOverlay();
      abortController = null;
    }
  });

  async function fetchRemoteHtmlFast(url) {
    if (window.EDM_PRIVACY?.get?.('externalChecks') === false) {
      throw new Error('External URL checks are disabled in Documentation privacy settings.');
    }

    const targetUrl = new URL(url);
    if (targetUrl.host.toLowerCase() !== 'mail.hsbc.com.hk') {
      throw new Error('Only mail.hsbc.com.hk URLs are allowed.');
    }

    const providerKey = (fetcherProviderSelect?.value || localStorage.getItem(FETCHER_PROVIDER_KEY) || 'google-apps-script').trim();
    const customBaseUrl = (fetcherCustomUrlInput?.value || localStorage.getItem(FETCHER_CUSTOM_URL_KEY) || '').trim();
    const provider = FETCHER_PROVIDERS[providerKey] || FETCHER_PROVIDERS['google-apps-script'];

    if (providerKey === 'custom' && !customBaseUrl) {
      throw new Error('Custom URL fetcher requires a worker URL. Please enter it in the HTML fetcher settings.');
    }

    const fetchUrl = provider.buildUrl(url, '', customBaseUrl);
    const isGoogleScript = providerKey === 'google-apps-script';
    const maxRetries = isGoogleScript ? 2 : 0;
    let lastError;
    const activeSignal = abortController?.signal;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      const abortFromGlobal = () => controller.abort();
      activeSignal?.addEventListener('abort', abortFromGlobal, { once: true });

      try {
        if (attempt > 0) {
          if (fetchOverlayStatus) fetchOverlayStatus.textContent = `Retrying (${attempt}/${maxRetries})...`;
          await new Promise(r => setTimeout(r, 2000));
        }

        const response = await fetch(fetchUrl, {
          signal: controller.signal,
          headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }
        });
        if (!response.ok) {
          const message = await response.text().catch(() => '');
          throw new Error(`${provider.label} HTTP ${response.status}: ${message}`);
        }
        const html = await response.text();
        if (!html || !/<html|<!doctype|<table|<body/i.test(html)) {
          throw new Error(`${provider.label} response is not valid HTML`);
        }
        return { html, via: provider.label };
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) continue;
      } finally {
        clearTimeout(timeoutId);
        activeSignal?.removeEventListener('abort', abortFromGlobal);
      }
    }
    throw lastError;
  }

  // Apply krhred values functionality
  const applyKrhredBtn = document.getElementById('applyKrhredBtn');
  const krhredInput = document.getElementById('krhredInput');
  const subjectInput = document.getElementById('subjectInput');
  const subjectOutput = document.getElementById('subjectOutput');
  const resetSubjectBtn = document.getElementById('resetSubjectBtn');

  bindReplaceOnFocus(originalUrlInput);
  bindReplaceOnFocus(krhredInput);
  bindReplaceOnFocus(subjectInput);

  // Collapse source bar
  const collapseSourceBtn = document.getElementById('collapseSourceBtn');
  const sourceBar = document.querySelector('.lc-source-bar');
  if (collapseSourceBtn && sourceBar) {
    document.querySelector('[data-focus-target="originalUrlInput"]')?.addEventListener('click', () => {
      if (sourceBar.classList.contains('is-collapsed')) collapseSourceBtn.click();
      originalUrlInput.focus();
    });
    collapseSourceBtn.addEventListener('click', () => {
      sourceBar.classList.toggle('is-collapsed');
    });
  }

  if (resetUrlBtn) {
    resetUrlBtn.addEventListener('click', () => {
      // If fetching, abort
      if (originalUrlInput.disabled && abortController) {
        abortController.abort();
        return;
      }
      if (originalUrlInput) originalUrlInput.value = '';
      if (downloadBtn) downloadBtn.style.display = 'none';
      if (manualPasteBtn) manualPasteBtn.style.display = 'none';
      if (textModeBtn) textModeBtn.style.display = 'none';
      setLayoutStatus('ready', 'URL cleared');
    });
  }

  if (resetSubjectBtn) {
    resetSubjectBtn.addEventListener('click', () => {
      if (subjectInput) subjectInput.value = '';
      if (subjectOutput) subjectOutput.value = '';
      setLayoutStatus('ready', 'Subject cleared');
    });
  }

  if (resetKrhredBtn) {
    resetKrhredBtn.addEventListener('click', () => {
      performClearAll();
      const sourceHtml = htmlInput.value;
      if (sourceHtml.trim()) {
        renderPreview(sourceHtml, 'Preview reset', originalUrlInput.value.trim());
        setLayoutView('preview');
      } else {
        renderPreview('', 'No layout loaded');
      }
      ('KRHRED preview reset to source HTML.', void 0);
    });
  }

  applyKrhredBtn.addEventListener('click', () => {
    ('Apply KRHRED button clicked', void 0);
    const krhredText = krhredInput.value.trim();
    ('KRHRED text length:', krhredText.length, void 0);
    ('KRHRED text preview:', krhredText.substring(0, 200), void 0);
    
    if (!krhredText) {
      ('No bulk KRHRED text. Applying manual KRHRED input fields.', void 0);
      if (htmlInput.value.trim()) {
        renderLayoutWithKrhredValues();
      }
      return;
    }

    // Parse krhred values in new format: attr:KRHRED_Unit_XX : <next line value>
    const lines = krhredText.split('\n');
    const krhredValues = {};
    ('Total lines:', lines.length, void 0);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const match = line.match(/^attr:\s*(KRHRED_Unit_\d+)\s*:?\s*$/i);
      if (match) {
        const key = match[1];
        const nextLine = lines[i + 1] ? lines[i + 1].trim() : '';
        const nextIsAttr = /^attr:\s*KRHRED_Unit_\d+\s*:?\s*$/i.test(nextLine);
        const value = nextIsAttr ? '' : nextLine;
        krhredValues[key] = value;
        (`Parsed: ${key} = ${value}`, void 0);
        if (!nextIsAttr) {
          i++; // skip value line
        }
      }
    }
    
    ('KRHRED values found:', krhredValues, void 0);

    // Apply values to corresponding input fields
    Object.keys(krhredValues).forEach(key => {
      const unitNumber = key.replace('KRHRED_Unit_', '');
      const inputField = ensureKrhredInput(unitNumber);
      (`Looking for input: krhred_unit_${unitNumber}`, void 0);
      if (inputField) {
        inputField.value = krhredValues[key];
        inputField.dispatchEvent(new Event('input')); // color update
        (`Applied value to unit ${unitNumber}`, void 0);
      } else {
        (`Input field not found for unit ${unitNumber}`, void 0);
      }
    });
    
    ('KRHRED values applied successfully!', void 0);

    // Apply KRHRED replacements to subject field if present
    if (subjectInput && subjectOutput) {
      const { values } = collectKrhredValues();
      subjectOutput.value = replaceKrhredPlaceholders(subjectInput.value, values, false);
    }

    if (Object.keys(krhredValues).length && htmlInput.value.trim()) {
      renderLayoutWithKrhredValues();
    }
  });

  // Update processed subject when KRHRED unit inputs change
  function updateSubjectFromKrhred() {
    if (!subjectInput || !subjectOutput) return;
    const { values } = collectKrhredValues();
    subjectOutput.value = replaceKrhredPlaceholders(subjectInput.value, values, false);
  }

  // Add listeners to existing KRHRED unit inputs
  getKrhredInputs().forEach(input => {
    input.addEventListener('input', updateSubjectFromKrhred);
  });

  function performClearAll() {
    // Clear all KRHRED unit values only
    const inputs = krhredUnitsContainer.querySelectorAll('input[id^="krhred_unit_"]');
    inputs.forEach(input => {
      input.value = '';
      input.style.backgroundColor = '';
    });

    // Clear KRHRED textarea only
    document.getElementById('krhredInput').value = '';

    // Clear subject fields
    if (subjectInput) subjectInput.value = '';
    if (subjectOutput) subjectOutput.value = '';
  }

  // Handle F5 refresh - clear data without prompt
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F5' || (e.ctrlKey && e.key === 'r')) {
      e.preventDefault();
      performClearAll();
      ('Data cleared. Refreshing page...', void 0);
      setTimeout(() => {
        window.location.reload();
      }, 100);
    }
  });

  // Check for stored source when page loads
  window.addEventListener('load', () => {
    const storedSource = localStorage.getItem('layoutCheckerSource');
    const storedURL = localStorage.getItem('layoutCheckerURL');

    if (storedSource) {
      htmlInput.value = storedSource;
      // generateKrhredColumns will be called by htmlInput input event
      if (storedURL) {
        originalUrlInput.value = storedURL;
        downloadBtn.style.display = 'flex';
        manualPasteBtn.style.display = 'flex';
      }
      ('Source code automatically pasted from previous page!', void 0);
    }
    localStorage.removeItem('layoutCheckerSource');
    localStorage.removeItem('layoutCheckerURL');
  });

  // State persistence - DISABLED
  // function saveState() {
  //   const state = {
  //     htmlContent: htmlInput.value,
  //     originalUrl: document.getElementById('originalUrlInput').value,
  //     krhredValues: {}
  //   };
  //   const krhredInputs = document.querySelectorAll('input[id^="krhred_unit_"]');
  //   krhredInputs.forEach(input => {
  //     state.krhredValues[input.id] = input.value;
  //   });
  //   localStorage.setItem('layoutChecker_state', JSON.stringify(state));
  // }

  // function loadState() {
  //   const saved = localStorage.getItem('layoutChecker_state');
  //   if (saved) {
  //     try {
  //       const state = JSON.parse(saved);
  //       if (state.htmlContent) { 
  //         htmlInput.value = state.htmlContent);
  //         // generateKrhredColumns will be called by editor.on('change') event
  //       }
  //       if (state.originalUrl) {
  //         document.getElementById('originalUrlInput').value = state.originalUrl;
  //         document.getElementById('downloadBtn').style.display = 'flex';
  //         document.getElementById('manualPasteBtn').style.display = 'flex';
  //       }
  //       if (state.krhredValues) {
  //         Object.keys(state.krhredValues).forEach(inputId => {
  //           const input = document.getElementById(inputId);
  //           if (input) {
  //             input.value = state.krhredValues[inputId];
  //             input.dispatchEvent(new Event('input'));
  //           }
  //         });
  //       }
  //     } catch (e) {
  //       console.error('Error loading state:', e);
  //     }
  //   }
  // }

  // Auto-update KRHRED columns when HTML content changes
  htmlInput.addEventListener('input', () => {
    const content = htmlInput.value;
    if (content.trim()) {
      generateKrhredColumns(content, false);
      setLayoutStatus('ready', 'Layout ready');
    } else {
      setLayoutStatus('empty', 'No layout loaded');
    }
  });
  // document.getElementById('originalUrlInput').addEventListener('input', saveState); // DISABLED
  // document.getElementById('krhredInput').addEventListener('input', saveState); // DISABLED


  // Auto-save for existing krhred inputs - DISABLED
  const existingKrhredInputs = document.querySelectorAll('input[id^="krhred_unit_"]');
  existingKrhredInputs.forEach(input => {
    // input.addEventListener('input', saveState); // DISABLED
  });


  // Load state when page loads - DISABLED
  // window.addEventListener('load', loadState); // DISABLED

  // Save state before leaving page - DISABLED
  // window.addEventListener('beforeunload', saveState); // DISABLED

  function updateFetcherUi() {
    const providerKey = fetcherProviderSelect?.value || 'google-apps-script';
    if (fetcherCustomUrlRow) fetcherCustomUrlRow.classList.toggle('hidden', providerKey !== 'custom');
  }

  if (fetcherProviderSelect) {
    const savedProvider = localStorage.getItem(FETCHER_PROVIDER_KEY);
    if (savedProvider && FETCHER_PROVIDERS[savedProvider]) {
      fetcherProviderSelect.value = savedProvider;
    }
    const savedCustomUrl = localStorage.getItem(FETCHER_CUSTOM_URL_KEY);
    if (savedCustomUrl && fetcherCustomUrlInput) fetcherCustomUrlInput.value = savedCustomUrl;
    updateFetcherUi();

    fetcherProviderSelect.addEventListener('change', () => {
      localStorage.setItem(FETCHER_PROVIDER_KEY, fetcherProviderSelect.value);
      updateFetcherUi();
      if (originalUrlInput?.value.trim()) {
        downloadBtn?.click();
      }
    });
  }
  if (fetcherCustomUrlInput) {
    fetcherCustomUrlInput.addEventListener('change', () => {
      const value = fetcherCustomUrlInput.value.trim();
      if (value) {
        try {
          new URL(value);
          localStorage.setItem(FETCHER_CUSTOM_URL_KEY, value);
        } catch {
          setLayoutStatus('error', 'Invalid custom fetcher URL');
          return;
        }
      } else {
        localStorage.removeItem(FETCHER_CUSTOM_URL_KEY);
      }
      if (originalUrlInput?.value.trim() && fetcherProviderSelect?.value === 'custom') {
        downloadBtn?.click();
      }
    });
  }
  if (resetFetcherBtn) {
    resetFetcherBtn.addEventListener('click', () => {
      localStorage.removeItem(FETCHER_PROVIDER_KEY);
      localStorage.removeItem(FETCHER_CUSTOM_URL_KEY);
      if (fetcherProviderSelect) fetcherProviderSelect.value = 'google-apps-script';
      if (fetcherCustomUrlInput) fetcherCustomUrlInput.value = '';
      updateFetcherUi();
      setLayoutStatus('ready', 'Fetcher reset to Google Apps Script');
    });
  }
