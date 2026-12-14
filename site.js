const projectList = document.querySelector('#projects');
const toggle = document.querySelector('.toggle-projects');
function showProjects(all) {
  projectList.classList.toggle('all', all);
  document.querySelector('#work-title').textContent = all ? 'All projects' : 'Selected work';
  toggle.querySelector('span').textContent = all ? 'Show selected' : 'View all projects';
  toggle.setAttribute('aria-expanded', String(all));
  for (const item of projectList.querySelectorAll('.extra')) item.hidden = !all;
}
toggle.hidden = false;
toggle.addEventListener('click', () => showProjects(!projectList.classList.contains('all')));
showProjects(false);

// Keep project links usable as bookmarks and support the browser’s back button.
const articles = document.querySelector('#articles');
const reader = document.querySelector('#reader');
const readerBody = reader.querySelector('.reader-body');
const video = document.querySelector('#intro video');

if (typeof reader.showModal === 'function') {
  articles.hidden = true;

  function updateArticle(autoplay = false) {
    const next = document.getElementById(location.hash.slice(1));
    const active = readerBody.firstElementChild;
    if (active && active === next) return;
    if (active) {
      active.querySelector('video')?.pause();
      reader.close();
      articles.prepend(active);
    }
    if (!next?.classList.contains('detail')) return;
    reader.querySelector('#reader-title').textContent = next.dataset.heading;
    readerBody.append(next);
    reader.classList.toggle('cinema', next.id === 'intro');
    reader.showModal();
    reader.scrollTop = 0;
    if (autoplay && next.contains(video)) {
      // Browsers can decline playback. Native controls remain available.
      video.play().catch(() => {});
    }
  }

  function closeReader() {
    if (history.state?.fromPortfolio) {
      history.back();
    } else {
      const target = reader.contains(video) ? 'top' : 'work';
      if (document.querySelector('.extra [href="' + location.hash + '"]')) showProjects(true);
      history.replaceState(null, '', '#' + target);
      updateArticle();
      document.getElementById(target).scrollIntoView({ behavior: 'instant' });
    }
  }

  for (const link of document.querySelectorAll('.project, .intro-link, .inline-link')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState({ fromPortfolio: true }, '', link.hash);
      updateArticle(true);
    });
  }
  reader.querySelector('button').addEventListener('click', closeReader);
  reader.addEventListener('cancel', event => {
    event.preventDefault();
    closeReader();
  });
  reader.addEventListener('click', event => {
    if (event.target !== reader) return;
    const rect = reader.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) closeReader();
  });
  window.addEventListener('hashchange', () => updateArticle());
  window.addEventListener('pagehide', () => reader.querySelector('video')?.pause());
  updateArticle();
}

for (const button of document.querySelectorAll('[data-copy]')) {
  let timer;
  button.hidden = false;
  button.addEventListener('click', async () => {
    const content = document.getElementById(button.dataset.copy);
    const feedback = button.nextElementSibling;
    const icon = button.querySelector('use');
    try {
      await navigator.clipboard.writeText(content.textContent.trim());
      icon.setAttribute('href', '#check');
      feedback.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(content);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent = 'Text selected. Use your device’s Copy command.';
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      icon.setAttribute('href', '#copy');
      feedback.textContent = '';
    }, 2800);
  });
}

const stepButtons = document.querySelectorAll('.steps .switcher button');
function chooseStep(button) {
  for (const item of stepButtons) {
    item.setAttribute('aria-pressed', String(item === button));
    document.getElementById(item.getAttribute('aria-controls')).hidden = item !== button;
  }
}
for (const button of stepButtons) button.addEventListener('click', () => chooseStep(button));
chooseStep(stepButtons[0]);
document.querySelector('.steps .switcher').hidden = false;

// Demonstrate just the source-title rule with a fictional project.
const nameInput = document.querySelector('#short-name');
const listing = document.querySelector('#source-title').textContent;
const words = text => text.match(/[a-z0-9']+/gi) || [];
const original = new Set(words(listing.toLowerCase()));
function checkName() {
  const candidate = words(nameInput.value);
  const additions = candidate.filter(word => !original.has(word.toLowerCase()));
  const result = document.querySelector('#result');
  if (candidate.length === 0 || nameInput.value.trim().length < 3) {
    result.textContent = 'Enter a project name of at least three characters.';
  } else if (additions.length > 0) {
    result.textContent = 'Held for review. The listing doesn’t include “' + additions.join('”, “') + '”.';
  } else {
    result.textContent = 'Passes the word check. Every word appears in the listing.';
  }
}
nameInput.addEventListener('input', checkName);
for (const button of document.querySelectorAll('[data-name]')) {
  button.addEventListener('click', () => {
    nameInput.value = button.dataset.name;
    checkName();
  });
}
checkName();
document.querySelector('#name-demo').hidden = false;

const flooring = document.querySelector('#flooring');
const dimensions = [...flooring.querySelectorAll('input')];
const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
function updateEstimate() {
  const request = document.querySelector('#request');
  const valid = dimensions.every(input => input.validity.valid);
  const [length, width] = dimensions.map(input => input.valueAsNumber);
  flooring.querySelector('[data-copy]').hidden = !valid;
  flooring.querySelector('[role="status"]').textContent = '';
  flooring.querySelector('[data-copy] use').setAttribute('href', '#copy');
  if (!valid) {
    request.textContent = 'Use 0.1 to 1,000 feet for each wall, with up to two decimal places.';
    return;
  }
  request.textContent = 'Could I get a flooring estimate for one room? It’s ' +
    quantity.format(length) + ' by ' + quantity.format(width) + ' feet, about ' +
    quantity.format(length * width) + ' square feet in total.';
}
flooring.addEventListener('input', updateEstimate);
flooring.hidden = false;
updateEstimate();
