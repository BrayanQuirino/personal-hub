import { addBirthdays, addDays, addRoutinePlan, birthdayDate, birthdayMessages, calendarMonthDays, calendarFamilyPayments, nextCalendarEvent, CATEGORIES, installWeeklyRoutine, installAcademyRoutine, installDailyLearning, MAX_REPEAT_DAYS, dayKey, parseDay, validDay, scheduleOn, rowsForDate, saveActivity, toggleArchive,
  applyTimedRoutinePlan, initializeChecklists, isGroceryList, saveChecklist, saveChecklistItem, installMealRoutine, installMealPrep, enableMealCompletion, tracksCompletion, activityCards, makeCompletion, saveCompletion, startActivityTimer, timeAtEnd, elapsedMs, pauseTimer, resumeTimer, finishTimer, activityTimeTotals, monthlyCompletionCounts, periodBounds, periodStats, uid } from './domain.js';
import { MAX_BACKUP_BYTES, decodeBackup, encodeBackup, parseBirthdayList, parseContactBirthdays, parseRoutinePlan } from './schema.js';
import { INDEXED_STATE_KEY, STORAGE_KEY } from './storage.js';
import { COMPLETIONS_CHANGED_KEY, openCompletionStorage } from './completion-storage.js';
import { enableAudio, audioReady, playChime, setKeepAwake, shortcutURL, downloadText, getApproximateLocation,
  enableActivityAlarmAudio, resumeActivityAlarmAudio, repairIPhoneRotationZoom } from './platform.js';
import { createActivityAlarms } from './activity-alarms.js';
import { clearAppleWeather, createWeatherClient, DEFAULT_WEATHER_LOCATION, readAppleWeather, saveAppleWeather, weatherDescription } from './weather.js';
import { activityArt, icon } from './activity-icons.js';
import { createSpendingView } from './spending-view.js';
import { createReceiptSync } from './receipt-sync.js';
import { captureCardPositions, settleCards } from './card-motion.js';

const $ = id => document.getElementById(id);
// Access storage lazily: even reading window.localStorage may throw in restricted browsers.
const browserStorage = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: key => window.localStorage.removeItem(key)
};
const { store, history } = await openCompletionStorage(browserStorage);
const weatherClient = createWeatherClient(browserStorage);
const modal = $('modal'), modalBody = $('modal-content');
let view = 'today', lastDay = dayKey(), lastInteraction = Date.now();
let manageCategory = '';
let calendarDate = dayKey();
let activityDate = dayKey();
let fieldCount = 0, previousFocus = null, ambientFocus = null, weatherError = '';
let showingDone = false, wakeStatus = 'Not active';
let workerRegistration = null, updatePending = false, lastUpdateCheck = 0, pendingWrites = 0;
let processingTimer = false, failedTimerId = null;
let countIn = null;
let activeCard = null, ambientHandoffTimeout = null;
let ambientProgressRender = 0;
let cardCompletionInProgress = false;
let cardExitDate = null;
const openLists = new Set();
let listsOpened = false;
let agendaRender = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, handler, className = 'secondary') {
  const node = element('button', text, className);
  node.type = 'button'; node.addEventListener('click', handler); return node;
}
function link(text, href, className = 'text-button external-link') {
  const node = element('a', text, className); node.href = href;
  if (href.startsWith('https://')) { node.target = '_blank'; node.rel = 'noopener noreferrer'; }
  return node;
}
function notice(text, error = false) {
  $('notice').textContent = text; $('notice').classList.toggle('error', error);
}
function commit(mutator, message = 'Saved on this device.') {
  try { store.update(mutator); render(); if (message) notice(message); return true; }
  catch (error) { render(); notice(error.message, true); return false; }
}
function openDialog(title) {
  cancelCountIn();
  if (!modal.open) previousFocus = document.activeElement;
  $('modal-title').textContent = title; modalBody.replaceChildren();
  if (!modal.open) modal.showModal();
  lastInteraction = Date.now();
}
function closeDialog() { modal.close(); }
function field(parent, label, type = 'text', value = '') {
  const wrapper = element('label', undefined, 'field'), caption = element('span', label);
  const input = element(type === 'textarea' || type === 'select' ? type : 'input');
  if (input.tagName === 'INPUT') input.type = type;
  input.id = `field-${++fieldCount}`; wrapper.htmlFor = input.id; input.value = value;
  wrapper.append(caption, input); parent.append(wrapper); return input;
}
function choice(parent, label, values, selected) {
  const input = field(parent, label, 'select');
  for (const [value, text] of values) { const option = element('option', text); option.value = value; input.append(option); }
  input.value = selected; return input;
}
function check(parent, text, checked) {
  const wrapper = element('label', undefined, 'checkbox-field'), input = element('input');
  input.type = 'checkbox'; input.checked = checked; wrapper.append(input, element('span', text)); parent.append(wrapper); return input;
}
function divider(parent) { parent.append(element('hr', undefined, 'divider')); }
function formError(parent) { const node = element('p', '', 'form-error'); node.setAttribute('role', 'alert'); parent.append(node); return node; }
function empty(parent, title, description, action) {
  const box = element('div', undefined, 'empty-state');
  box.append(element('span', '+', 'empty-symbol'), element('h3', title), element('p', description, 'muted'));
  if (action) box.append(action); parent.append(box);
}
function formatDate(date) { return new Date(`${date}T12:00:00`).toLocaleDateString('en', { month: 'short', day: 'numeric' }); }
function renderHeaderDate(date) {
  const label = $('date-label');
  label.dateTime = date;
  label.textContent = parseDay(date).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', ...($('calendar-banner').hidden ? { year: 'numeric' } : {})
  });
}
function renderCalendarNotice() {
  const today = dayKey();
  const event = nextCalendarEvent(store.state, today);
  const banner = $('calendar-banner');
  banner.hidden = !event;
  banner.closest('.app-header').classList.toggle('has-calendar-notice', Boolean(event));
  const date = event && (event.date.slice(0, 4) === today.slice(0, 4) ? formatDate(event.date) :
    parseDay(event.date).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }));
  $('calendar-message').textContent = event ? `${date} · ${event.title}` : '';
  if (event) banner.setAttribute('aria-label', `View ${event.birthday ? 'birthday for ' : ''}${event.title} on ${date} in Calendar`);
  renderHeaderDate(view === 'calendar' ? calendarDate : view === 'today' ? activityDate : today);
}
function scheduleSummary(schedule) {
  const repeat = { once: 'Once · stays until complete', daily: 'Every day', weekly: 'Every week', monthly: `Every month (day ${parseDay(schedule.startDate).getDate()})`, interval: `Every ${schedule.intervalDays} days` };
  return `${repeat[schedule.frequency]}${schedule.startTime ? ` · ${schedule.startTime}` : ''} · ${schedule.minutes} min per session`;
}
function clockTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:` : ''}${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

async function completionsFor(state, first, last = first, carryOver = false, includePastOneOffs = false) {
  if (!store.generation) return state.completions;
  if (!history) throw new Error('Activity history is unavailable on this device.');
  const additional = carryOver || includePastOneOffs ? state.activities.flatMap(activity => {
    const schedule = scheduleOn(activity, first);
    return (!activity.archivedOn || includePastOneOffs) && schedule?.frequency === 'once' && schedule.startDate < first ? [[activity.id, schedule.startDate]] : [];
  }) : [];
  return history.read(store.generation, first, last, additional);
}

async function setActivityCompleted(row, checked, timerUsed = false) {
  const timer = store.state.timer;
  const matchingTimer = timer?.activityId === row.activity.id && timer.occurrenceDate === row.date;
  if (checked && matchingTimer && !stopTimer(timer.id)) return false;
  const record = makeCompletion(row.activity, row.date, Date.now(), checked && (timerUsed || matchingTimer));
  if (!store.generation) {
    const saved = commit(next => saveCompletion(next, record, checked), checked ? 'Activity completed.' : 'Activity marked pending.');
    await render();
    return saved;
  }
  pendingWrites++;
  try {
    if (!history) throw new Error('Activity history is unavailable on this device.');
    const generation = store.generation;
    await history.change(generation, record, checked);
    if (store.generation !== generation) throw new Error('Your data was restored in another window. Try the change again.');
    activityAlarms.invalidate();
    try { browserStorage.setItem(COMPLETIONS_CHANGED_KEY, uid()); } catch { /* Other tabs can reload from IndexedDB. */ }
    await render();
    notice(checked ? 'Activity completed.' : 'Activity marked pending.');
    return true;
  } catch (failure) {
    await render();
    notice(failure.message, true);
    return false;
  } finally { pendingWrites--; }
}

async function render() {
  renderCalendarNotice();
  if (view === 'today' && activityDate === cardExitDate) return;
  const state = store.state, renderId = ++agendaRender;
  let completions = [];
  if (view === 'today') {
    try { completions = await completionsFor(state, activityDate, activityDate, activityDate === dayKey(), showingDone); }
    catch (failure) {
      if (renderId === agendaRender) {
        $(showingDone ? 'completed-activity-list' : 'activity-list').replaceChildren(element('p', failure.message, 'muted list-empty'));
        notice(failure.message, true);
      }
      return;
    }
    if (renderId !== agendaRender || activityDate === cardExitDate) return;
  }
  const content = $('content'), scrollTop = content.scrollTop;
  $('storage-fault').hidden = !store.fault;
  $('storage-fault').textContent = store.fault ?? '';
  $('connection-status').replaceChildren(element('i'), document.createTextNode(store.fault ? 'Storage needs attention' : navigator.onLine ? `Saved on this device · ${state.sharedRoutineRevision ? 'Schedule r' + state.sharedRoutineRevision : 'Schedule pending'}` : 'Offline · saved on this device'));
  const today = dayKey(), date = parseDay(activityDate);
  const isToday = activityDate === today;
  $('today-title').textContent = isToday ? 'Today' : activityDate === addDays(today, 1) ? 'Tomorrow' :
    activityDate === addDays(today, -1) ? 'Yesterday' : date.toLocaleDateString('en', { weekday: 'long' });
  $('day-prev').disabled = activityDate === '2000-01-01';
  $('day-next').disabled = activityDate === '2100-12-31';
  const rows = rowsForDate({ ...state, completions }, activityDate, isToday);
  if (showingDone) {
    const shown = new Set(rows.map(row => row.activity.id));
    const byId = new Map(state.activities.map(activity => [activity.id, activity]));
    for (const entry of completions) {
      if (entry.date >= activityDate || dayKey(new Date(entry.completedAt)) !== activityDate || shown.has(entry.activityId)) continue;
      const activity = byId.get(entry.activityId);
      const schedule = activity && scheduleOn(activity, entry.date);
      if (schedule?.frequency !== 'once') continue;
      rows.push({ activity, schedule, date: entry.date, done: true, overdue: true });
      shown.add(entry.activityId);
    }
  }
  const cards = activityCards(rows);
  const list = $('activity-list'); list.replaceChildren();
  const completedList = $('completed-activity-list'); completedList.replaceChildren();
  renderActivityStatus();
  activeCard = null;
  for (const cardEntry of cards) {
    const { row, key, done } = cardEntry;
    const destination = done ? completedList : list;
    const append = card => { card.dataset.cardKey = key; destination.append(card); };
    if (cardEntry.meal) {
      append(renderMealCard(cardEntry, isToday, state.timer));
      continue;
    }
    if (row.schedule?.protected) {
      append(renderProtectedActivity(row, isToday));
      continue;
    }
    const timer = state.timer;
    if (isToday && !done && timer?.activityId === row.activity.id && timer.occurrenceDate === row.date) {
      append(renderActiveActivityCard(row, timer));
      continue;
    }
    const card = element('article', undefined, `activity-card${row.done ? ' is-done' : ''}`);
    card.dataset.category = row.activity.category;
    const canStart = isToday && !row.done && Boolean(row.schedule?.minutes);
    const completion = isToday || row.done ? completionButton(row) : null;
    const detail = button('', () => {
      if (completion && !row.done) completion.click();
      else activityDetails(row.activity.id, row.date);
    }, 'activity-detail');
    detail.id = `activity-open-${row.activity.id}`;
    if (completion && !row.done) detail.setAttribute('aria-label', `Mark complete: ${row.activity.title}`);
    const meta = element('span', undefined, 'activity-meta');
    meta.textContent = [row.activity.category, row.schedule && `${row.schedule.minutes} min`,
      row.overdue && `Since ${formatDate(row.date)}`].filter(Boolean).join(' · ');
    const copy = element('span', undefined, 'activity-copy');
    copy.append(element('span', row.activity.title, 'activity-name'), meta);
    const illustration = renderActivityIllustration(row, card);
    detail.append(renderActivityTime(row), illustration, copy);
    card.append(detail);
    if (canStart) {
      card.classList.add('has-play');
      card.append(activityPlayButton(row));
    }
    if (completion) card.append(completion);
    append(card);
  }
  if (!list.childElementCount) list.append(element('p', rows.length ? 'No activities left for this day.' : 'No activities scheduled.', 'muted list-empty'));
  if (!completedList.childElementCount) completedList.append(element('p', 'No completed activities for this day.', 'muted list-empty'));
  renderTimer();
  if (view === 'insights') renderInsights();
  if (view === 'lists') renderLists();
  if (view === 'spending') renderSpending();
  if (view === 'calendar') renderCalendar();
  if (!$('ambient').hidden) renderAmbientProgress();
  renderWeather();
  content.scrollTop = scrollTop;
}

function renderActivityTime(row) {
  return element('span', row.schedule?.startTime ?? '—', 'activity-time');
}

function renderActivityIllustration(row, card) {
  const illustration = element('span', undefined, 'activity-illustration');
  const art = activityArt(row.activity);
  card.dataset.art = art.subject;
  const image = element('img', undefined, 'activity-art');
  image.src = art.url; image.alt = ''; image.decoding = 'async'; image.loading = 'lazy';
  illustration.append(image);
  return illustration;
}

async function completeFromCard(row, control, removeCard, beforeSave, showCheck = true) {
  if (cardCompletionInProgress || (!row.done && activityDate !== dayKey())) return;
  const list = $('activity-list');
  const tile = control.closest('[data-card-key]');
  const departing = removeCard && !row.done && tile?.parentElement === list;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const positions = departing ? captureCardPositions(list) : null;
  const date = activityDate;
  const timer = store.state.timer;
  const timerUsed = timer?.activityId === row.activity.id && timer.occurrenceDate === row.date;
  control.disabled = true;
  cardCompletionInProgress = true;
  pendingWrites++;
  try {
    if (!row.done) {
      if (showCheck) control.replaceChildren(icon('check'));
      if (departing) {
        cardExitDate = date;
        tile.classList.add('card-completing');
      } else {
        control.classList.add('step-completing');
      }
      const target = departing ? tile : control;
      await new Promise(resolve => {
        const timeout = setTimeout(finish, departing && !reducedMotion ? 510 : 290);
        function finish(event) {
          if (event && event.target !== target) return;
          clearTimeout(timeout);
          target.removeEventListener('animationend', finish);
          resolve();
        }
        target.addEventListener('animationend', finish);
      });
    }
    if (activityDate !== date || (!row.done && dayKey() !== date) || (beforeSave && !beforeSave())) {
      cardExitDate = null;
      render();
      return;
    }
    cardExitDate = null;
    const saved = await setActivityCompleted(row, !row.done, timerUsed);
    if (saved && positions && view === 'today' && activityDate === date) {
      settleCards(list, positions);
    }
    if (view === 'today') {
      const replacement = $(`activity-complete-${row.activity.id}`);
      const focus = replacement && !replacement.closest('[hidden]') ? replacement :
        $(showingDone ? 'completed-activity-list' : 'activity-list').querySelector('button');
      (focus ?? $(showingDone ? 'activity-done-toggle' : 'activity-pending-toggle')).focus({ preventScroll: true });
    }
  } finally {
    cardExitDate = null;
    control.disabled = false;
    pendingWrites--;
    cardCompletionInProgress = false;
  }
}

function activityPlayButton(row) {
  const play = button('', () => {
    if (activityDate === dayKey()) beginCountIn(row);
  }, 'activity-play');
  play.append(icon('play'));
  play.setAttribute('aria-label', `Start timer: ${row.activity.title}`);
  return play;
}

function completionButton(row, className = 'activity-complete', removeCard = true, beforeSave) {
  const toggle = button('', async () => {
    await completeFromCard(row, toggle, removeCard, beforeSave);
  }, className);
  toggle.id = `activity-complete-${row.activity.id}`;
  toggle.append(icon('check'));
  toggle.setAttribute('aria-label', `${row.done ? 'Mark pending' : 'Mark complete'}: ${row.activity.title}`);
  return toggle;
}

function renderMealCard({ meal, cook, eat, completionStep, done }, isToday, timer) {
  const card = element('article', undefined, 'activity-card meal-card');
  card.dataset.meal = meal.toLowerCase();
  card.setAttribute('aria-label', meal);
  const steps = element('div', undefined, 'meal-steps');
  const cookingActive = isToday && timer?.activityId === cook.activity.id && timer.occurrenceDate === cook.date;
  const canPlay = isToday && !done && !cook.done && !cook.schedule?.protected && cook.schedule?.minutes && !cookingActive;
  const completion = completionStep && (isToday || completionStep.done)
    ? completionButton(completionStep, 'activity-complete', true, !done && cookingActive ? () => stopTimer(timer.id) : undefined)
    : null;
  card.classList.toggle('is-done', done);
  steps.classList.toggle('has-check', Boolean(completion));
  steps.classList.toggle('has-play', Boolean(canPlay));
  for (const [row, cooking] of [[cook, true], [eat, false]]) {
    const primary = completionStep === row;
    const step = element('div', undefined, cooking ? 'meal-step meal-cook' : 'meal-step meal-eat');
    const active = cooking && cookingActive;
    const canComplete = isToday && !row.done && (tracksCompletion(row) || (cooking && canPlay));
    const detail = button('', () => {
      if (canComplete && primary && completion) completion.click();
      else if (canComplete) completeFromCard(row, detail, false, active ? () => stopTimer(timer.id) : undefined, false);
      else activityDetails(row.activity.id, row.date, !primary && row.done ? row : null);
    }, 'meal-step-detail');
    if (canComplete) detail.setAttribute('aria-label', `Mark complete: ${row.activity.title}`);
    const art = element('img', undefined, 'meal-step-art');
    art.src = cooking ? './assets/activity-cook.webp' : './assets/activity-meal.webp';
    art.alt = ''; art.loading = 'lazy'; art.decoding = 'async';
    const text = element('span', undefined, 'meal-step-copy');
    const meta = [row.schedule?.startTime, cooking && row.schedule?.minutes && `${row.schedule.minutes} min`].filter(Boolean).join(' · ');
    text.append(element('strong', cooking ? '1. Cook' : `2. ${meal}`),
      element('span', row.activity.archivedOn ? meta : row.done ? [meta, 'Done'].filter(Boolean).join(' · ') : active ? 'Timer active' : meta));
    detail.append(art, text);
    step.append(detail);
    steps.append(step);
  }
  card.append(steps);
  if (completion) card.append(completion);
  if (canPlay) card.append(activityPlayButton(cook));
  return card;
}

function renderProtectedActivity(row, isToday) {
  const card = element('article', undefined, `activity-card activity-protected${row.done ? ' is-done' : ''}`);
  card.dataset.category = row.activity.category;
  const completion = (isToday || row.done) && tracksCompletion(row) ? completionButton(row) : null;
  const detail = button('', () => {
    if (completion && !row.done) completion.click();
    else activityDetails(row.activity.id, row.date);
  }, 'activity-detail');
  if (completion && !row.done) detail.setAttribute('aria-label', `Mark complete: ${row.activity.title}`);
  const copy = element('span', undefined, 'activity-copy');
  const end = timeAtEnd(row.schedule.startTime, row.schedule.minutes);
  copy.append(element('span', row.activity.title, 'activity-name'),
    element('span', `Until ${end} · ${row.activity.details || 'Reserved time'}`, 'activity-meta'));
  detail.append(renderActivityTime(row), renderActivityIllustration(row, card), copy);
  card.append(detail);
  if (completion) card.append(completion);
  return card;
}

async function navigate(next, focusCalendarDay = false) {
  cancelCountIn();
  view = next;
  if (next === 'today') { activityDate = dayKey(); showingDone = false; }
  for (const item of ['today', 'calendar', 'insights', 'lists', 'spending']) $(`${item}-view`).hidden = item !== next;
  document.querySelectorAll('[data-view]').forEach(node => {
    if (node.dataset.view === next) node.setAttribute('aria-current', 'page'); else node.removeAttribute('aria-current');
  });
  if (next === 'calendar') {
    ++agendaRender;
    renderCalendar();
  } else if (next === 'lists' && store.state.lists === undefined && !store.fault) commit(initializeChecklists, '');
  else await render();
  if (view !== next) return;
  const content = $('content');
  content.scrollTop = 0;
  const target = focusCalendarDay ? $('calendar-days').querySelector('[aria-pressed="true"]') : content;
  (target ?? content).focus({ preventScroll: true });
}

async function moveActivityDay(offset) {
  cancelCountIn();
  const next = addDays(activityDate, offset);
  if (!validDay(next)) return;
  activityDate = next;
  $('content').scrollTop = 0;
  await render();
  if ($(offset < 0 ? 'day-prev' : 'day-next').disabled) $(offset < 0 ? 'day-next' : 'day-prev').focus();
}

function renderActivityStatus() {
  $('activity-list').hidden = showingDone;
  $('completed-activity-list').hidden = !showingDone;
  $('activity-pending-toggle').setAttribute('aria-pressed', String(!showingDone));
  $('activity-done-toggle').setAttribute('aria-pressed', String(showingDone));
}

function showActivityStatus(done) {
  if (showingDone === done) return;
  showingDone = done;
  renderActivityStatus();
  $('content').scrollTop = 0;
  render();
}

function cancelCountIn(holdOverlay = false) {
  if (!countIn) return;
  clearTimeout(countIn.timeout);
  const focus = countIn.focus;
  countIn = null;
  $('activity-count-in').hidden = !holdOverlay;
  $('content').inert = false;
  if (focus?.isConnected) focus.focus({ preventScroll: true });
}

function beginCountIn(row) {
  if (countIn) return;
  if (store.state.settings.sound) enableAudio().catch(() => {});
  const overlay = $('activity-count-in');
  const request = { focus: document.activeElement, timeout: null };
  countIn = request;
  overlay.dataset.category = row.activity.category;
  overlay.hidden = false;
  overlay.focus({ preventScroll: true });
  $('content').inert = true;
  async function showNumber(number) {
    if (countIn !== request) return;
    if (number > 0) {
      overlay.replaceChildren(element('span', String(number)));
      request.timeout = setTimeout(() => showNumber(number - 1), 1000);
      return;
    }
    cancelCountIn(true);
    try {
      const today = dayKey();
      if (view === 'today' && activityDate === today && !document.hidden) {
        const completions = await completionsFor(store.state, today, today, true);
        if (view === 'today' && activityDate === dayKey() && !countIn && !document.hidden &&
            commit(next => {
              const context = { ...next, completions };
              startActivityTimer(context, row.activity.id, row.date);
              next.timer = context.timer;
            }, '') && enterAmbient(true)) return;
      }
    } catch (failure) { notice(failure.message, true); }
    if (!countIn) clearAmbientHandoff();
  }
  showNumber(3);
}

function changeTimerState(id) {
  return commit(next => {
    if (next.timer?.id !== id) throw new Error('This session has changed. Review your current activity.');
    if (next.timer.runningSince === null) resumeTimer(next.timer); else pauseTimer(next.timer);
  }, '');
}

function stopTimer(id) {
  return commit(next => {
    if (next.timer?.id !== id) throw new Error('This session has changed. Review your current activity.');
    finishTimer(next);
  }, 'Focus time saved.');
}

function renderActiveActivityCard(row, timer) {
  const card = element('article', undefined, 'activity-card activity-card-active');
  card.dataset.category = row.activity.category;
  const title = element('span', row.activity.title, 'activity-name');
  const clock = element('span', undefined, 'activity-session-clock');
  clock.setAttribute('role', 'timer');
  clock.setAttribute('aria-label', 'Focus time remaining');
  const actions = element('div', undefined, 'activity-session-actions');
  const pause = button('Pause', () => {
    if (changeTimerState(timer.id)) (activeCard?.pause ?? $('timer-pause')).focus({ preventScroll: true });
  }, 'secondary');
  const stop = button('Stop', () => {
    if (stopTimer(timer.id)) ($(`activity-open-${row.activity.id}`) ?? $('content')).focus({ preventScroll: true });
  }, 'secondary');
  actions.append(pause, stop);
  const completion = completionButton(row, 'activity-complete', true, () => stopTimer(timer.id));
  const readout = button('', () => completion.click(), 'activity-session-readout');
  readout.setAttribute('aria-label', `Mark complete and save time: ${row.activity.title}`);
  readout.append(title, clock);
  const header = element('div', undefined, 'activity-session-heading');
  header.append(renderActivityTime(row), renderActivityIllustration(row, card));
  card.append(header, readout, actions, completion);
  activeCard = { clock, pause };
  return card;
}

function renderCalendar() {
  renderCalendarNotice();
  const state = store.state, today = dayKey(), month = calendarDate.slice(0, 7);
  const year = Number(month.slice(0, 4));
  const dates = new Map();
  for (const birthday of state.birthdays ?? []) {
    const date = birthdayDate(birthday, year);
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push(birthday.name);
  }
  const events = new Map();
  for (const event of state.calendarEvents ?? []) {
    if (!events.has(event.date)) events.set(event.date, []);
    events.get(event.date).push(event);
  }
  $('calendar-month-label').textContent = parseDay(calendarDate).toLocaleDateString('en', { month: 'long', year: 'numeric' });
  $('calendar-today').textContent = `Today · ${parseDay(today).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}`;
  $('calendar-prev').disabled = month === '2000-01';
  $('calendar-next').disabled = month === '2100-12';
  const days = calendarMonthDays(month);
  for (const date of days) {
    if (!date) continue;
    const activity = calendarFamilyPayments(state.activities, date);
    if (!activity) continue;
    const entries = events.get(date) ?? [];
    if (!entries.some(event => event.title.trim().toLowerCase() === activity.title.trim().toLowerCase())) {
      events.set(date, [...entries, { title: activity.title, activity: true }]);
    }
  }
  const grid = $('calendar-days');
  grid.replaceChildren(...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => element('span', day, 'calendar-weekday')));
  for (const date of days) {
    if (!date) { grid.append(element('span')); continue; }
    const tile = button(String(Number(date.slice(-2))), () => {
      calendarDate = date;
      renderCalendar();
      grid.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    }, 'calendar-day');
    const count = dates.get(date)?.length ?? 0;
    const eventCount = events.get(date)?.length ?? 0;
    tile.setAttribute('aria-pressed', String(date === calendarDate));
    if (date === today) tile.setAttribute('aria-current', 'date');
    const label = parseDay(date).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    tile.setAttribute('aria-label', `${label}${count ? `, ${count} ${count === 1 ? 'birthday' : 'birthdays'}` : ''}${eventCount ? `, ${eventCount} ${eventCount === 1 ? 'event' : 'events'}` : ''}`);
    if (count || eventCount) {
      const mark = element('span', undefined, 'calendar-birthday-dot');
      mark.setAttribute('aria-hidden', 'true');
      tile.append(mark);
    }
    grid.append(tile);
  }
  $('calendar-day-label').textContent = parseDay(calendarDate).toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' });
  const agenda = $('calendar-agenda');
  agenda.replaceChildren();
  const names = dates.get(calendarDate) ?? [];
  const dayEvents = events.get(calendarDate) ?? [];
  for (const name of names) {
    const entry = element('div', undefined, 'calendar-entry calendar-birthday');
    entry.append(element('span', name), element('span', 'Birthday', 'muted'));
    agenda.append(entry);
  }
  for (const event of dayEvents) {
    const entry = element('div', undefined, 'calendar-entry');
    entry.append(element('span', event.title), element('span', event.activity ? 'Monthly activity' : 'Time not set', 'muted'));
    agenda.append(entry);
  }
  if (!names.length && !dayEvents.length) agenda.append(element('p', 'No events scheduled.', 'muted list-empty'));
}

function moveCalendarMonth(direction) {
  const starts = `${calendarDate.slice(0, 7)}-01`;
  const next = direction < 0 ? `${addDays(starts, -1).slice(0, 7)}-01` : `${addDays(starts, 32).slice(0, 7)}-01`;
  if (!validDay(next)) return;
  calendarDate = dayKey().slice(0, 7) === next.slice(0, 7) ? dayKey() : next;
  renderCalendar();
  const control = $(direction < 0 ? 'calendar-prev' : 'calendar-next');
  if (control.disabled) $(direction < 0 ? 'calendar-next' : 'calendar-prev').focus({ preventScroll: true });
}

function activityEditor(id, startDate = dayKey()) {
  const activity = store.state.activities.find(item => item.id === id);
  const original = JSON.stringify(activity);
  const existing = activity ? scheduleOn(activity, dayKey()) ?? activity.schedules.at(-1) : null;
  openDialog(activity ? 'Edit activity' : 'New activity');
  const form = element('form'); form.addEventListener('submit', event => event.preventDefault());
  const title = field(form, 'Activity name', 'text', activity?.title ?? ''); title.required = true; title.maxLength = 120;
  const details = field(form, 'Details (optional)', 'textarea', activity?.details ?? ''); details.maxLength = 4000;
  const category = choice(form, 'Category', CATEGORIES.map(item => [item, item]), activity?.category ?? 'Personal');
  const frequency = choice(form, 'Repeat', [['once', 'Once (until complete)'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month (day of start date)'], ['interval', 'Every N days']], existing?.frequency ?? 'once');
  const interval = field(form, 'Days between sessions', 'number', existing?.intervalDays ?? 3);
  interval.min = 2; interval.max = MAX_REPEAT_DAYS; interval.step = 1;
  const grid = element('div', undefined, 'form-grid'); form.append(grid);
  const date = field(grid, 'Start date', 'date', existing?.startDate ?? startDate);
  date.required = true; date.min = existing?.startDate < dayKey() ? existing.startDate : dayKey(); date.max = '2100-12-31';
  const end = field(grid, 'End date (optional)', 'date', existing?.endDate ?? '');
  end.max = date.max;
  const minutes = field(form, 'Minutes per session', 'number', existing?.minutes ?? 15); minutes.required = true; minutes.min = 1; minutes.max = 1440; minutes.step = 1;
  const startTime = field(form, 'Start time (optional)', 'time', existing?.startTime ?? '');
  startTime.step = 60;
  const protectedTime = check(form, 'Reserve this time without a focus timer', Boolean(existing?.protected));
  const mealCompletion = check(form, 'Allow marking this reserved time as complete', Boolean(existing?.mealCompletion));
  function syncScheduleFields() {
    interval.disabled = frequency.value !== 'interval';
    interval.required = !interval.disabled;
    interval.parentElement.hidden = interval.disabled;
    end.disabled = frequency.value === 'once';
    end.parentElement.hidden = end.disabled;
    end.min = date.value;
    startTime.required = protectedTime.checked;
    mealCompletion.parentElement.hidden = !protectedTime.checked;
  }
  frequency.addEventListener('change', syncScheduleFields);
  date.addEventListener('input', syncScheduleFields);
  protectedTime.addEventListener('change', syncScheduleFields);
  syncScheduleFields();
  if (activity) form.append(element('p', 'Schedule edits take effect today. Past completion and time records are kept.', 'hint'));
  const error = formError(form), save = element('button', 'Save activity', 'primary wide'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  form.addEventListener('submit', () => {
    if (!form.reportValidity()) return;
    if (date.value < dayKey() && date.value !== existing?.startDate) { error.textContent = 'Choose today or a future start date.'; return; }
    if (id && !store.state.activities.some(item => item.id === id)) { error.textContent = 'This activity is no longer available.'; return; }
    const result = commit(next => {
      if (id && JSON.stringify(next.activities.find(item => item.id === id)) !== original) throw new Error('This activity changed in another window. Copy your edits, then reopen it.');
      saveActivity(next, { title: title.value.trim(), details: details.value.trim(),
        category: category.value, frequency: frequency.value, startDate: date.value, startTime: startTime.value,
        minutes: Number(minutes.value), protected: protectedTime.checked, mealCompletion: mealCompletion.checked,
        intervalDays: interval.disabled ? undefined : Number(interval.value), endDate: end.disabled ? undefined : end.value }, id);
    });
    if (result) closeDialog(); else error.textContent = $('notice').textContent;
  });
  title.focus();
}

function activityDetails(id, date, todayRow = null) {
  const activity = store.state.activities.find(item => item.id === id); if (!activity) return;
  const schedule = scheduleOn(activity, date) ?? activity.schedules.at(-1);
  openDialog(activity.title);
  modalBody.append(element('p', `${activity.category} · ${formatDate(date)}`, 'eyebrow'),
    element('p', scheduleSummary(schedule), 'hint'));
  if (activity.details) modalBody.append(element('p', activity.details, 'dialog-details'));
  modalBody.append(button('Edit activity', () => activityEditor(id), 'secondary'));
  if (todayRow && tracksCompletion(todayRow)) {
    modalBody.append(button(todayRow.done ? 'Mark pending' : 'Mark complete', async () => {
      const action = document.activeElement;
      action.disabled = true;
      await setActivityCompleted(todayRow, !todayRow.done);
      closeDialog();
    }, 'text-button'));
  }
  if (schedule.protected) return;
  const timerName = store.state.settings.timerShortcut, reminderName = store.state.settings.reminderShortcut;
  if (timerName || reminderName) {
    divider(modalBody); modalBody.append(element('h3', 'On your iPhone', 'section-label'));
    if (timerName) {
      const nativeTimer = link('Start native timer ↗', shortcutURL(timerName, String(schedule.minutes)), 'secondary external-link wide');
      modalBody.append(nativeTimer, element('p', 'Starts your configured Shortcut. Native and web timers are separate; time is not synced.', 'hint'));
    }
    if (reminderName) modalBody.append(link('Create native reminder ↗', shortcutURL(reminderName, activity.title), 'text-button external-link'));
  } else {
    modalBody.append(button('Set up native timers & reminders', showSetup, 'text-button'));
  }
}

function manageActivities() {
  openDialog('All activities');
  modalBody.append(button('Import routine plan', () => importRoutinePlan(), 'text-button'));
  if (!store.state.activities.length) { empty(modalBody, 'No activities yet.', 'Your scheduled and archived activities will appear here.', button('New activity', () => activityEditor(), 'primary')); return; }
  modalBody.append(button('+ New activity', () => activityEditor(), 'primary'));
  const filter = choice(modalBody, 'Category', [['', 'All categories'], ...CATEGORIES.map(category => [category, category])], manageCategory);
  const type = choice(modalBody, 'Repeat', [['', 'All activities'], ['once', 'Once (until complete)']], '');
  const activities = [...store.state.activities].reverse().sort((a, b) => b.createdAt - a.createdAt);
  modalBody.append(element('p', 'Newest first', 'hint'));
  const list = element('div');
  modalBody.append(list);
  for (const activity of activities) {
    const schedule = scheduleOn(activity, dayKey()) ?? activity.schedules.at(-1);
    const item = element('div', undefined, 'manage-item');
    item.dataset.category = activity.category;
    item.dataset.frequency = schedule.frequency;
    const dates = schedule.endDate ? `${formatDate(schedule.startDate)} to ${formatDate(schedule.endDate)}` : `Starts ${formatDate(schedule.startDate)}`;
    item.append(element('p', activity.title), element('p', `${activity.category} · ${scheduleSummary(schedule)}`, 'hint'),
      element('p', `${dates} · Added ${formatDate(dayKey(new Date(activity.createdAt)))}`, 'hint'));
    const controls = element('div', undefined, 'button-row');
    controls.append(button('Details', () => activityDetails(activity.id, dayKey()), 'text-button'),
      button('Edit', () => activityEditor(activity.id), 'text-button'), button(activity.archivedOn ? 'Restore' : 'Archive', async () => {
      if (store.state.timer?.activityId === activity.id) { notice('Save or discard this activity’s timer before archiving.', true); return; }
      if (!activity.archivedOn && !confirm('Archive this activity? Unfinished activities disappear from today and future dates. Your history is kept.')) return;
      try {
        const completions = activity.archivedOn && schedule.frequency === 'once' ?
          await completionsFor(store.state, schedule.startDate) : [];
        if (commit(next => {
          toggleArchive({ ...next, completions }, activity.id);
        }, activity.archivedOn ? 'Activity restored.' : 'Activity archived.')) manageActivities();
      } catch (failure) { notice(failure.message, true); }
    }, 'text-button'));
    item.append(controls); list.append(item);
  }
  const noMatch = element('p', 'No matching activities.', 'muted list-empty');
  list.append(noMatch);
  function applyCategory() {
    manageCategory = filter.value;
    for (const item of list.querySelectorAll('.manage-item')) {
      item.hidden = (Boolean(manageCategory) && item.dataset.category !== manageCategory) ||
        (type.value === 'once' && item.dataset.frequency !== 'once');
    }
    noMatch.hidden = Boolean(list.querySelector('.manage-item:not([hidden])'));
  }
  filter.addEventListener('change', applyCategory);
  type.addEventListener('change', applyCategory);
  applyCategory();
}

function importText(title, instructions, label, maxLength, onImport, value = '') {
  openDialog(title);
  const form = element('form', undefined, 'stack');
  form.append(element('p', instructions, 'hint'));
  const input = field(form, 'Plan or list', 'textarea', value);
  input.required = true; input.maxLength = maxLength;
  const error = formError(form);
  const save = element('button', label, 'primary'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try { onImport(input.value, error); }
    catch (failure) { error.textContent = failure.message; }
  });
}

function importRoutinePlan(prefill = '') {
  importText('Import routine plan', 'Paste a plan link or use Day HH:MM | minutes | category | activity name. Plans with times update matching activities and keep their history.',
    'Apply plan', 12000, (input, error) => {
      const plan = parseRoutinePlan(routineFromLink(input) ?? input);
      if (plan.some(item => item.startTime || item.day === 'retire')) {
        if (!commit(next => applyTimedRoutinePlan(next, plan), 'Schedule updated.')) { error.textContent = $('notice').textContent; return; }
        closeDialog(); navigate('today');
        return;
      }
      let added = 0;
      if (!commit(next => { added = addRoutinePlan(next, plan); }, '')) { error.textContent = $('notice').textContent; return; }
      notice(added ? `Added ${added} ${added === 1 ? 'activity' : 'activities'}.` : 'These routines are already in Hub.');
      manageActivities();
    }, prefill);
}

function routineFromLink(input) {
  try {
    const url = new URL(input.trim());
    if (url.origin !== location.origin) return null;
    return new URLSearchParams(url.hash.slice(1)).get('routine');
  } catch { return null; }
}

function openPreparedRoutine() {
  if (modal.open || !location.hash.startsWith('#routine=')) return;
  const plan = routineFromLink(location.href);
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    parseRoutinePlan(plan);
    if (!$('ambient').hidden) exitAmbient();
    importRoutinePlan(plan);
  } catch (failure) { notice(failure.message, true); }
}

function importBirthdays() {
  importText('Import birthdays', 'Paste calendar results from Shortcuts. Each line must contain the event date and name: YYYY-MM-DD | Name.',
    'Save birthdays', 70000, (input, error) => {
      const entries = parseBirthdayList(input);
      if (!commit(next => addBirthdays(next, entries), 'Birthdays saved on this device.')) { error.textContent = $('notice').textContent; return; }
      showBirthdays();
    });
}

function importContactBirthdays() {
  openDialog('Import from Contacts');
  const form = element('form', undefined, 'stack');
  form.append(element('p', 'Choose a .vcf file exported from Contacts. Hub reads birthdays on this device and keeps only names and birthday dates.', 'hint'));
  const file = field(form, 'Contacts file', 'file');
  file.accept = '.vcf,text/vcard,text/x-vcard'; file.required = true;
  const error = formError(form);
  const save = element('button', 'Import birthdays', 'primary'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const selected = file.files[0];
    if (!selected) return;
    save.disabled = true;
    try {
      if (selected.size > 5000000) throw new Error('Choose a contacts file under 5 MB.');
      const entries = parseContactBirthdays(await selected.text());
      if (!form.isConnected || !modal.open) return;
      if (!commit(next => addBirthdays(next, entries), 'Contact birthdays saved on this device.')) {
        error.textContent = $('notice').textContent; return;
      }
      showBirthdays();
    } catch (failure) { error.textContent = failure.message; }
    finally { save.disabled = false; }
  });
}

function showBirthdays() {
  openDialog('Birthdays');
  const messages = birthdayMessages(store.state.birthdays);
  modalBody.append(button('Import from Contacts', importContactBirthdays, 'primary'),
    button('Paste birthday list', importBirthdays, 'text-button'));
  if (!messages.length) modalBody.append(element('p', store.state.birthdays?.length ? 'No birthday messages to dismiss.' : 'No birthdays imported yet.', 'hint'));
  for (const message of messages) {
    const item = element('div', undefined, 'manage-item');
    item.append(element('p', message.name), element('p', message.date, 'hint'));
    const dismiss = button('Dismiss message', () => {
      const changed = commit(next => {
        const current = birthdayMessages(next.birthdays).find(item => item.id === message.id);
        if (current?.date !== message.date) throw new Error('This birthday message changed in another window.');
        next.birthdays.find(item => item.id === message.id).dismissedThrough = message.date;
      }, 'Birthday message dismissed.');
      if (changed) showBirthdays();
    }, 'secondary');
    dismiss.setAttribute('aria-label', `Dismiss birthday message for ${message.name}, ${message.date}`);
    item.append(dismiss); modalBody.append(item);
  }
  if (!store.state.birthdays?.length) return;
  const saved = element('details');
  saved.append(element('summary', 'Saved birthdays'));
  for (const birthday of store.state.birthdays) {
    const item = element('div', undefined, 'manage-item');
    const date = formatDate(`2000-${birthday.monthDay}`);
    const remove = button('Remove birthday', () => {
      if (!confirm(`Remove ${birthday.name} and their birthday messages from Hub?`)) return;
      if (commit(next => { next.birthdays = next.birthdays.filter(item => item.id !== birthday.id); }, 'Birthday removed.')) showBirthdays();
    }, 'text-button');
    remove.setAttribute('aria-label', `Remove birthday for ${birthday.name}`);
    item.append(element('p', `${birthday.name} · ${date}`), remove);
    saved.append(item);
  }
  modalBody.append(saved);
}

function renderTimer() {
  const timer = store.state.timer;
  $('active-timer').hidden = !timer || Boolean(activeCard) || view !== 'today' || activityDate !== dayKey();
  $('ambient-timer').hidden = !timer;
  $('ambient').classList.toggle('ambient-in-session', Boolean(timer));
  if (!timer) return;
  $('active-timer').dataset.category = timer.category;
  $('ambient-timer').dataset.category = timer.category;
  const remaining = timer.targetMs - elapsedMs(timer);
  $('timer-title').textContent = timer.title;
  $('timer-clock').textContent = clockTime(remaining);
  $('timer-state').textContent = remaining <= 0 ? 'SESSION COMPLETE' : timer.runningSince === null ? 'PAUSED' : 'FOCUS SESSION';
  const pauseLabel = timer.runningSince === null ? 'Resume' : 'Pause';
  $('timer-pause').textContent = pauseLabel;
  $('timer-pause').disabled = remaining <= 0;
  if (activeCard) {
    activeCard.clock.textContent = clockTime(remaining);
    activeCard.pause.textContent = pauseLabel;
    activeCard.pause.disabled = remaining <= 0;
  }
  $('ambient-activity').textContent = timer.title;
  $('ambient-countdown').textContent = clockTime(remaining);
  $('ambient-session-state').textContent = `${timer.category} · ${remaining <= 0 ? 'Session complete' : timer.runningSince === null ? 'Paused' : 'Focus'}`;
}

function tick() {
  if (updatePending && !document.hidden && !modal.open && !activityAlarms.isOpen && !pendingWrites && $('ambient').hidden &&
      $('activity-count-in').hidden && !store.fault && Date.now() - lastInteraction >= 1000) {
    updatePending = false;
    window.location.reload();
    return;
  }
  const today = dayKey();
  if (today !== lastDay) {
    if (calendarDate === lastDay) calendarDate = today;
    if (activityDate === lastDay) activityDate = today;
    lastDay = today; render();
  }
  const timer = store.state.timer;
  // Never assume a background interval ran. Recompute from persisted timestamps on return.
  if (!store.fault && !document.hidden && timer && timer.id !== failedTimerId && !timer.alerted && elapsedMs(timer) >= timer.targetMs && !processingTimer) {
    processingTimer = true;
    const result = commit(next => { pauseTimer(next.timer); next.timer.alerted = true; }, 'Your focus session is complete. Save your time when ready.');
    if (result && store.state.settings.sound) playChime();
    if (!result) failedTimerId = timer.id;
    processingTimer = false;
  }
  renderTimer();
  activityAlarms.tick();
  if (!$('ambient').hidden) updateAmbientClock();
  if (!document.hidden && !modal.open && !activityAlarms.isOpen && $('ambient').hidden && store.state.settings.idleMinutes > 0 &&
    Date.now() - lastInteraction >= store.state.settings.idleMinutes * 60000) enterAmbient();
}

let timePeriod = 'week', insightMonth = '', insightsRender = 0;

async function renderInsights(focusMonthButton) {
  const parent = $('insights-content'), renderId = ++insightsRender;
  if (!parent.childElementCount) parent.append(element('p', 'Reading activity history…', 'hint'));
  const state = store.state, today = dayKey(), year = today.slice(0, 4);
  const currentMonth = today.slice(0, 7);
  const month = insightMonth && insightMonth <= currentMonth ? insightMonth : currentMonth;
  const first = new Date(`${month}-01T00:00:00`);
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const yearStart = `${year}-01-01`;
  const weekStart = periodBounds('week', today, today).start;
  const timeStart = weekStart < yearStart ? weekStart : yearStart;
  let completions, timeCompletions, monthlyRecords;
  try {
    if (store.generation && !history) throw new Error('Activity history is unavailable on this device.');
    [completions, timeCompletions, monthlyRecords] = await Promise.all([
      completionsFor(state, yearStart, today),
      store.generation ? history.readCompletedBetween(store.generation, new Date(`${timeStart}T00:00:00`).getTime(),
        new Date(`${addDays(today, 1)}T00:00:00`).getTime()) : state.completions,
      month !== currentMonth && store.generation ? history.readCompletedBetween(store.generation, first.getTime(), next.getTime()) : null
    ]);
  }
  catch (failure) {
    if (view === 'insights' && renderId === insightsRender) parent.replaceChildren(element('p', failure.message, 'hint'));
    return;
  }
  if (view !== 'insights' || renderId !== insightsRender) return;
  const scrollTop = $('content').scrollTop;
  const result = element('div');
  const activityState = { ...state, completions, timeCompletions };
  const daily = periodStats(activityState, 'day', today, today);
  const progress = element('section', undefined, 'insights-daily-progress');
  const summary = element('div', undefined, 'progress-summary');
  summary.append(element('h2', 'Today'), element('span', `${daily.done} of ${daily.due} done`));
  const bar = element('progress');
  bar.max = daily.due || 1;
  bar.value = daily.done;
  bar.setAttribute('aria-label', 'Activities complete today');
  progress.append(summary, bar);
  result.append(progress);
  const monthControl = monthlyChart(result, month, currentMonth, monthlyRecords ?? timeCompletions, focusMonthButton);
  timeChart(result, activityState, today);
  categoryPie(result, daily, 'Today by category');
  for (const [period, title] of [['month', 'This month'], ['year', 'This year']]) {
    categoryPie(result, periodStats(activityState, period, today, today), title);
  }
  parent.replaceChildren(result);
  $('content').scrollTop = scrollTop;
  monthControl?.focus({ preventScroll: true });
}

const chartNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });

function chartTicks(max, wholeNumbers) {
  const target = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = Math.max(wholeNumbers ? 1 : 0.001,
    [1, 2, 5, 10].find(factor => factor * magnitude >= target) * magnitude);
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

function valueAxis(ticks, className) {
  const axis = element('div', undefined, className);
  axis.setAttribute('aria-hidden', 'true');
  for (const [index, value] of ticks.entries()) {
    const mark = element('span', chartNumber.format(value));
    mark.style.setProperty('--position', `${index / (ticks.length - 1) * 100}%`);
    axis.append(mark);
  }
  return axis;
}

function horizontalBars(parent, entries, labelAxis, units) {
  const max = entries.reduce((largest, entry) => Math.max(largest, entry.value), 0.01);
  const ticks = chartTicks(max, false);
  const ceiling = ticks.at(-1);
  const chart = element('div', undefined, 'insight-horizontal');
  chart.style.setProperty('--grid-step', `${100 / (ticks.length - 1)}%`);
  const list = element('ul', undefined, 'insight-bars');
  list.setAttribute('role', 'list');
  for (const { label, value, text, category } of entries) {
    const item = element('li');
    if (category) item.dataset.category = category;
    const caption = element('div', undefined, 'insight-bar-label');
    caption.append(element('span', label), element('strong', text));
    const track = element('div', undefined, 'insight-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span');
    fill.style.width = `${value / ceiling * 100}%`;
    track.append(fill);
    item.append(caption, track);
    list.append(item);
  }
  chart.append(element('p', labelAxis, 'insight-label-axis'), list,
    valueAxis(ticks, 'insight-value-x'), element('p', units, 'insight-x-title'));
  parent.append(chart);
}

function monthlyChart(parent, month, currentMonth, records, focusDirection) {
  const figure = element('figure', undefined, 'chart-card');
  const header = element('div', undefined, 'calendar-month');
  const heading = element('h2', parseDay(`${month}-01`).toLocaleDateString('en', { year: 'numeric', month: 'long' }));
  const changeMonth = offset => {
    const date = parseDay(`${month}-01`);
    date.setMonth(date.getMonth() + offset);
    insightMonth = dayKey(date).slice(0, 7);
    renderInsights(offset);
  };
  const previous = button('‹', () => changeMonth(-1), 'icon-button');
  previous.setAttribute('aria-label', 'Previous completion month');
  previous.disabled = month === '2000-01';
  const next = button('›', () => changeMonth(1), 'icon-button');
  next.setAttribute('aria-label', 'Next completion month');
  next.disabled = month >= currentMonth;
  header.append(previous, heading, next);
  const days = monthlyCompletionCounts(records, month);
  const max = days.reduce((largest, day) => Math.max(largest, day.done), 1);
  const ticks = chartTicks(max, true);
  const ceiling = ticks.at(-1);
  const plot = element('div', undefined, 'insight-month-plot');
  plot.style.setProperty('--grid-step', `${100 / (ticks.length - 1)}%`);
  plot.style.setProperty('--day-count', String(days.length));
  const list = element('ol', undefined, 'insight-days');
  list.setAttribute('role', 'list');
  const dayAxis = element('div', undefined, 'insight-day-axis');
  dayAxis.setAttribute('aria-hidden', 'true');
  for (const [index, { date, done }] of days.entries()) {
    const item = element('li');
    const description = `${formatDate(date)}: ${done} completed`;
    item.title = description;
    const fill = element('span', undefined, 'insight-day-bar');
    fill.style.height = `${done / ceiling * 100}%`;
    fill.setAttribute('aria-hidden', 'true');
    item.append(element('span', description, 'sr-only'), fill);
    list.append(item);
    if (index === 0 || ((index + 1) % 5 === 0 && index < days.length - 2) || index === days.length - 1) {
      const label = element('span', String(index + 1));
      label.style.gridColumn = String(index + 1);
      dayAxis.append(label);
    }
  }
  plot.append(valueAxis(ticks, 'insight-value-y'), list, dayAxis, element('p', 'Day of month', 'insight-x-title'));
  figure.append(header, element('p', 'Activities completed', 'insight-label-axis'), plot);
  parent.append(figure);
  if (focusDirection < 0) return previous.disabled ? next : previous;
  if (focusDirection > 0) return next.disabled ? previous : next;
}

function timeChart(parent, state, today) {
  const figure = element('figure', undefined, 'chart-card');
  figure.append(element('h2', 'Time spent by activity'));
  const controls = element('div', undefined, 'segmented time-period');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Time period');
  const values = element('div');
  const minutes = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
  const periods = [['week', 'This week'], ['month', 'This month'], ['year', 'This year']];
  function display() {
    values.replaceChildren();
    for (const control of controls.children) control.setAttribute('aria-pressed', String(control.dataset.period === timePeriod));
    const totals = activityTimeTotals(state, timePeriod, today);
    if (!totals.length) {
      values.append(element('p', 'No time recorded in this period.', 'chart-empty'));
      return;
    }
    horizontalBars(values, totals.map(({ title, category, durationMs }) => ({
      label: title, category, value: durationMs / 60000, text: durationMs < 6000 ? '< 0.1 min' : `${minutes.format(durationMs / 60000)} min`
    })), 'Activity', 'Minutes');
  }
  for (const [period, label] of periods) {
    const control = button(label, () => { timePeriod = period; display(); });
    control.dataset.period = period;
    controls.append(control);
  }
  figure.append(controls, values);
  parent.append(figure);
  display();
}

function categoryPie(parent, stats, title) {
  const figure = element('figure', undefined, 'chart-card completion-pie-card');
  figure.append(element('h2', title));
  parent.append(figure);
  if (!stats.due) {
    figure.append(element('p', 'No planned activities in this period.', 'chart-empty'));
    return;
  }
  figure.append(element('p', `${stats.done} of ${stats.due} activities complete`, 'hint'));
  const layout = element('div', undefined, 'completion-pie-layout');
  const namespace = 'http://www.w3.org/2000/svg';
  const pie = document.createElementNS(namespace, 'svg');
  pie.setAttribute('viewBox', '0 0 100 100');
  pie.setAttribute('class', 'completion-pie');
  pie.setAttribute('aria-hidden', 'true');
  const legend = element('ul', undefined, 'completion-pie-legend');
  const slices = [...stats.categories.filter(item => item.due), { category: 'Remaining', done: stats.due - stats.done }];
  const percentage = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
  let offset = 0;
  for (const { category, done, due } of slices) {
    const share = done / stats.due;
    if (share > 0) {
      const slice = document.createElementNS(namespace, 'circle');
      for (const [name, value] of Object.entries({ cx: 50, cy: 50, r: 25, pathLength: 100,
        'stroke-dasharray': `${share * 100} 100`, 'stroke-dashoffset': -offset, transform: 'rotate(-90 50 50)' })) {
        slice.setAttribute(name, value);
      }
      slice.dataset.category = category;
      pie.append(slice);
      offset += share * 100;
    }
    const item = element('li');
    item.dataset.category = category;
    item.append(element('span', due ? `${category} · ${done}/${due}` : category),
      element('strong', percentage.format(share)));
    legend.append(item);
  }
  layout.append(pie, legend);
  figure.append(layout);
}

function renderLists() {
  const collection = store.state.lists ?? [];
  const parent = $('checklists');
  parent.replaceChildren();
  if (!listsOpened && collection.length) { openLists.add(collection[0].id); listsOpened = true; }
  for (const checklist of collection) {
    const card = element('details', undefined, 'checklist-card');
    card.id = `list-${checklist.id}`;
    card.open = openLists.has(checklist.id);
    const groceries = isGroceryList(checklist.title);
    card.classList.toggle('is-groceries', groceries);
    const summary = element('summary', undefined, 'checklist-summary');
    const mark = element('span', undefined, 'checklist-mark');
    mark.append(icon(groceries ? 'basket' : 'checklist'));
    const heading = element('span', undefined, 'checklist-heading');
    const items = groceries ? checklist.items.filter(item => !item.checked) : checklist.items;
    const checked = items.filter(item => item.checked).length;
    const count = groceries ? `${items.length} to buy` : `${checked} of ${items.length} checked`;
    heading.append(element('strong', checklist.title), element('span', count, 'muted'));
    summary.append(mark, heading, icon('chevron'));
    card.append(summary);
    card.addEventListener('toggle', () => {
      if (!card.isConnected) return;
      if (card.open) openLists.add(checklist.id); else openLists.delete(checklist.id);
    });
    for (const item of items) {
      const row = element('div', undefined, 'checklist-item');
      const label = element('label', undefined, 'checklist-toggle');
      const toggle = element('input');
      toggle.type = 'checkbox'; toggle.checked = item.checked;
      toggle.id = `check-${checklist.id}-${item.id}`;
      if (groceries) toggle.setAttribute('aria-label', `Mark bought: ${item.text}`);
      toggle.addEventListener('change', () => {
        const nextItemId = row.nextElementSibling?.querySelector('input[type="checkbox"]')?.id;
        commit(next => saveChecklistItem(next, checklist.id, { checked: toggle.checked }, item.id), groceries ? 'Item removed from the grocery list.' : '');
        ($(toggle.id) ?? (nextItemId && $(nextItemId)) ?? $(card.id)?.querySelector('summary'))?.focus({ preventScroll: true });
      });
      label.append(toggle, element('span', item.text));
      const edit = button('', () => checklistItemEditor(checklist.id, item), 'icon-button');
      edit.setAttribute('aria-label', `Edit item: ${item.text}`);
      edit.append(icon('edit'));
      row.append(label, edit); card.append(row);
    }
    const form = element('form', undefined, 'checklist-add');
    const input = field(form, 'New item', 'text');
    input.parentElement.firstElementChild.classList.add('sr-only');
    input.required = true; input.maxLength = 240; input.placeholder = 'New item';
    input.id = `add-item-${checklist.id}`; input.parentElement.htmlFor = input.id;
    const add = element('button', 'Add item', 'primary'); add.type = 'submit'; form.append(add);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      const saved = commit(next => saveChecklistItem(next, checklist.id, { text }), '');
      const replacement = $(input.id);
      if (!replacement) return;
      if (!saved) replacement.value = text;
      replacement.focus({ preventScroll: true });
    });
    card.append(form, button('List settings', () => checklistEditor(checklist), 'text-button checklist-settings'));
    parent.append(card);
  }
  if (!collection.length) parent.append(element('p', 'No lists yet.', 'muted list-empty'));
  $('saved-notes').hidden = !store.state.notes.length;
  if (!$('saved-notes').hidden) renderNotes();
}

function checklistEditor(checklist) {
  openDialog(checklist ? 'List settings' : 'New list');
  const form = element('form', undefined, 'stack');
  const input = field(form, 'List name', 'text', checklist?.title ?? '');
  input.required = true; input.maxLength = 80;
  const error = formError(form), save = element('button', 'Save list', 'primary'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  if (checklist) modalBody.append(button('Delete list', () => {
    if (!confirm(`Delete “${checklist.title}” and its items?`)) return;
    if (commit(next => { next.lists = next.lists.filter(item => item.id !== checklist.id); }, 'List deleted.')) closeDialog();
    else error.textContent = $('notice').textContent;
  }, 'danger-button'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    let id;
    if (!commit(next => { id = saveChecklist(next, input.value.trim(), checklist?.id); }, '')) {
      error.textContent = $('notice').textContent; return;
    }
    openLists.add(id);
    const card = $(`list-${id}`);
    if (card) card.open = true;
    closeDialog();
  });
}

function checklistItemEditor(listId, item) {
  openDialog('Edit item');
  const form = element('form', undefined, 'stack');
  const input = field(form, 'Item', 'text', item.text);
  input.required = true; input.maxLength = 240;
  const error = formError(form), save = element('button', 'Save item', 'primary'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (commit(next => saveChecklistItem(next, listId, { text: input.value.trim() }, item.id), '')) closeDialog();
    else error.textContent = $('notice').textContent;
  });
  modalBody.append(button('Remove item', () => {
    if (!confirm(`Remove “${item.text}” from this list?`)) return;
    if (commit(next => {
      const checklist = next.lists?.find(list => list.id === listId);
      if (checklist) checklist.items = checklist.items.filter(entry => entry.id !== item.id);
    }, 'Item removed.')) closeDialog();
    else error.textContent = $('notice').textContent;
  }, 'danger-button'));
}

function renderNotes() {
  const parent = $('notes-list'); parent.replaceChildren();
  if (!store.state.notes.length) { parent.append(element('p', 'No notes yet.', 'muted list-empty')); return; }
  for (const note of [...store.state.notes].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const card = element('article', undefined, 'note-card'); card.append(element('p', note.text, 'note-text'));
    const footer = element('footer'), time = element('time', new Date(note.updatedAt).toLocaleDateString('en', { month: 'short', day: 'numeric' }));
    time.dateTime = new Date(note.updatedAt).toISOString();
    const actions = element('div', undefined, 'button-row');
    const edit = button('Edit', () => noteEditor(note.id), 'text-button'); edit.setAttribute('aria-label', `Edit note: ${note.text.slice(0, 40)}`);
    const remove = button('Delete', () => {
      if (confirm('Delete this note? Export a backup first if you want to keep it.')) commit(next => { next.notes = next.notes.filter(item => item.id !== note.id); }, 'Note deleted.');
    }, 'text-button'); remove.setAttribute('aria-label', `Delete note: ${note.text.slice(0, 40)}`);
    actions.append(edit, remove); footer.append(time, actions); card.append(footer); parent.append(card);
  }
}

function noteEditor(id) {
  const existing = store.state.notes.find(note => note.id === id);
  openDialog(existing ? 'Edit note' : 'New note');
  const form = element('form'), input = field(form, 'Your note', 'textarea', existing?.text ?? ''); input.required = true; input.maxLength = 10000;
  const error = formError(form), save = element('button', 'Save note', 'primary wide'); save.type = 'submit'; form.append(save); modalBody.append(form);
  form.addEventListener('submit', event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    if (commit(next => {
      const note = next.notes.find(item => item.id === id), now = Date.now();
      if (id && !note) throw new Error('This note was deleted in another window. Copy your text before closing.');
      if (note && note.updatedAt !== existing.updatedAt) throw new Error('This note changed in another window. Copy your edits and reopen it.');
      if (note) Object.assign(note, { text: input.value.trim(), updatedAt: now });
      else next.notes.push({ id: uid(), text: input.value.trim(), createdAt: now, updatedAt: now });
    }, 'Note saved.')) closeDialog(); else error.textContent = $('notice').textContent;
  });
  input.focus();
}

function settings() {
  openDialog('Settings');
  const management = element('div', undefined, 'button-row');
  management.append(button('All activities', manageActivities, 'secondary'), button('Birthdays', showBirthdays, 'secondary'));
  modalBody.append(management);
  const config = store.state.settings, form = element('form');
  const ambientDelay = field(form, 'Ambient mode after idle minutes (0 = off)', 'number', config.idleMinutes);
  ambientDelay.min = 0; ambientDelay.max = 60; ambientDelay.step = 1; ambientDelay.required = true;
  const keepAwake = check(form, 'Keep the screen awake when supported', config.keepAwake);
  const sound = check(form, 'Play an in-app chime when focus ends', config.sound);
  const audioFeedback = element('p', audioReady() ? 'Sound is ready while the app is open.' : 'Sound needs a tap after opening the app.', 'hint'); audioFeedback.setAttribute('role', 'status');
  form.append(button('Enable sound', async () => {
    try { await enableAudio(); sound.checked = true; audioFeedback.textContent = 'Sound is ready. Save settings to keep it enabled.'; }
    catch (error) { audioFeedback.textContent = error.message; }
  }), audioFeedback, element('p', `Keep awake: ${wakeStatus}. Native timers are recommended for alarms while locked.`, 'hint'));
  divider(form); form.append(element('h3', 'Activity alarms', 'section-label'));
  const alarmSound = check(form, 'Play sound for activity alarms', config.alarmSound !== false);
  const alarmFeedback = element('p', 'Timed activities alert 15, 10 and 5 minutes before they start while Hub is visible. Sound follows Silent Mode on supported devices.', 'hint');
  alarmFeedback.setAttribute('role', 'status');
  alarmSound.addEventListener('change', async () => {
    if (!alarmSound.checked) return;
    try {
      await enableActivityAlarmAudio();
      alarmFeedback.textContent = 'Alarm sound is ready. Save settings to keep it enabled.';
    } catch (failure) {
      alarmSound.checked = false;
      alarmFeedback.textContent = failure.message;
    }
  });
  form.append(button('Test alarm sound', async () => {
    try {
      await enableActivityAlarmAudio(true);
      alarmSound.checked = true;
      alarmFeedback.textContent = 'Chime played. Check the Ring/Silent switch and volume if you did not hear it. Save to keep alarm sound on.';
    } catch (failure) {
      alarmFeedback.textContent = failure.message;
    }
  }, 'text-button'), alarmFeedback);
  divider(form); form.append(element('h3', 'Apple Shortcuts', 'section-label'));
  const nativeTimer = field(form, 'Timer shortcut name (optional)', 'text', config.timerShortcut); nativeTimer.maxLength = 100;
  const nativeReminder = field(form, 'Reminder shortcut name (optional)', 'text', config.reminderShortcut); nativeReminder.maxLength = 100;
  form.append(button('Read setup instructions', showSetup, 'text-button'));
  divider(form); form.append(element('h3', 'Weather', 'section-label'));
  const weatherEnabled = check(form, 'Show weather in ambient mode', !config.weatherDisabled);
  const customWeather = check(form, 'Use a different location than Mexico City', Boolean(config.weather));
  const weatherLabel = field(form, 'Location label', 'text', config.weather?.label ?? ''); weatherLabel.maxLength = 80;
  const grid = element('div', undefined, 'form-grid'); form.append(grid);
  const latitude = field(grid, 'Latitude', 'number', config.weather?.latitude ?? ''); latitude.min = -90; latitude.max = 90; latitude.step = 'any';
  const longitude = field(grid, 'Longitude', 'number', config.weather?.longitude ?? ''); longitude.min = -180; longitude.max = 180; longitude.step = 'any';
  const locationFeedback = element('p', '', 'hint'); locationFeedback.setAttribute('role', 'status');
  form.append(button('Use my approximate location', async () => {
    locationFeedback.textContent = 'Waiting for location permission…';
    try {
      const location = await getApproximateLocation();
      latitude.value = location.latitude; longitude.value = location.longitude;
      if (!weatherLabel.value.trim()) weatherLabel.value = 'Local weather';
      weatherEnabled.checked = true; customWeather.checked = true; syncWeatherFields();
      locationFeedback.textContent = 'Approximate location added. Save settings to connect.';
    } catch (failure) { locationFeedback.textContent = failure.message; }
  }), locationFeedback, element('p', 'The default forecast uses fixed Mexico City coordinates. Open-Meteo receives the forecast coordinates and your IP address.', 'hint'), link('Weather data by Open-Meteo ↗', 'https://open-meteo.com/'));
  function syncWeatherFields() {
    for (const input of [weatherLabel, latitude, longitude]) {
      input.disabled = !weatherEnabled.checked || !customWeather.checked;
      input.required = !input.disabled;
    }
  }
  weatherEnabled.addEventListener('change', syncWeatherFields);
  customWeather.addEventListener('change', syncWeatherFields); syncWeatherFields();
  const error = formError(form), save = element('button', 'Save settings', 'primary wide'); save.type = 'submit'; form.append(save); modalBody.append(form);
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const nextWeather = !weatherEnabled.checked ? config.weather : customWeather.checked ?
      { label: weatherLabel.value.trim(), latitude: Number(Number(latitude.value).toFixed(2)), longitude: Number(Number(longitude.value).toFixed(2)) } : null;
    if (!commit(next => {
      if (JSON.stringify(next.settings) !== JSON.stringify(config)) throw new Error('Settings changed in another window. Reopen Settings before saving.');
      next.settings = { idleMinutes: Number(ambientDelay.value), keepAwake: keepAwake.checked,
      sound: sound.checked, alarmSound: alarmSound.checked, timerShortcut: nativeTimer.value.trim(), reminderShortcut: nativeReminder.value.trim(),
      weather: nextWeather, weatherDisabled: !weatherEnabled.checked }; })) {
      error.textContent = $('notice').textContent; return;
    }
    if (JSON.stringify(config.weather) !== JSON.stringify(nextWeather)) weatherClient.clear();
    weatherError = ''; closeDialog();
    await applyWakeLock(); refreshWeather();
  });
  divider(modalBody);
  modalBody.append(button('Import Apple Weather', appleWeatherEditor, 'secondary wide'));
  if (readAppleWeather(browserStorage)) modalBody.append(button('Clear Apple Weather reading', () => {
    try { clearAppleWeather(browserStorage); renderWeather(); refreshWeather(); settings(); }
    catch { notice('Could not clear the Apple Weather reading.', true); }
  }, 'text-button'));
  divider(modalBody); modalBody.append(element('h3', 'Spending', 'section-label'),
    button('Add expense', addExpense, 'text-button'), button('Import receipt', importReceipt, 'text-button'),
    button('Count product', countProduct, 'text-button'));
  divider(modalBody); modalBody.append(element('h3', 'Your data', 'section-label'), element('p', 'Export regularly. Browser storage can be cleared by iOS, device settings or uninstalling the app. Backups include notes and any configured weather coordinates.', 'hint'));
  if (store.generation && history) modalBody.append(element('p', 'Activity history: IndexedDB', 'hint'));
  modalBody.append(button('Export JSON backup', async () => {
    try {
      if (store.fault) { notice('Use Export recovery file to preserve the unreadable data first.', true); return; }
      const state = store.state;
      const completions = await completionsFor(state, '2000-01-01', '2100-12-31');
      downloadText(encodeBackup({ ...state, completions }), `personal-hub-backup-${dayKey()}.json`); notice('Backup prepared. Save it in Files.');
    } catch (error) { notice(error.message, true); }
  }, 'secondary wide'));
  modalBody.append(button('Export completed activities', async () => {
    try {
      if (store.fault) throw new Error('Recover the saved data before exporting activity history.');
      const completions = await completionsFor(store.state, '2000-01-01', '2100-12-31');
      const json = JSON.stringify({ format: 'personal-hub-completions', version: 1, completions });
      downloadText(json, `personal-hub-completions-${dayKey()}.json`);
      notice('Activity history prepared. Save it in Files.');
    } catch (failure) { notice(failure.message, true); }
  }, 'secondary wide'));
  if (store.fault) modalBody.append(button('Export recovery file', () => {
    try {
      if (store.raw === null) throw new Error('Saved data cannot be read in this browser. Check Safari storage settings before restoring.');
      downloadText(store.raw, `personal-hub-recovery-${dayKey()}.json`);
    }
    catch (error) { notice(error.message, true); }
  }, 'secondary wide'));
  const restore = field(modalBody, 'Restore a JSON backup', 'file'); restore.accept = '.json,application/json';
  const restoreFeedback = formError(modalBody);
  modalBody.append(button('Restore selected backup', async () => {
    const file = restore.files[0]; if (!file) { restoreFeedback.textContent = 'Select a backup first.'; return; }
    if (file.size > MAX_BACKUP_BYTES) { restoreFeedback.textContent = 'The backup must be no larger than 2.5 MB.'; return; }
    const revision = store.state.revision;
    pendingWrites++;
    try {
      const historyStamp = browserStorage.getItem(COMPLETIONS_CHANGED_KEY);
      const data = decodeBackup(await file.text());
      if (revision !== store.state.revision) throw new Error('Data changed while reading the file. Select Restore again.');
      if (!confirm(`Replace all local data with ${data.activities.length} activities, ${data.notes.length} notes and ${data.sessions.length} time records? Export your current data first. Restored timers are paused. Weather will be turned off until you enable it again.`)) return;
      if (data.timer) pauseTimer(data.timer);
      if (store.state.weeklyRoutineInstalled) data.weeklyRoutineInstalled = true;
      if (store.state.dailyBasicsInstalled) data.dailyBasicsInstalled = true;
      if (store.state.mealRoutineInstalled) data.mealRoutineInstalled = true;
      if (data.mealRoutineInstalled) enableMealCompletion(data);
      if (data.mealRoutineInstalled) installMealPrep(data);
      installAcademyRoutine(data);
      installDailyLearning(data);
      // Importing a file must not silently grant location sharing or audio/screen permissions.
      data.settings.weather = null; data.settings.weatherDisabled = true; data.settings.keepAwake = false; data.settings.sound = false; data.settings.alarmSound = false;
      if (store.generation && !history) throw new Error('Activity history is unavailable on this device.');
      if (history) {
        const generation = await history.stage(data.completions);
        if (revision !== store.state.revision || browserStorage.getItem(COMPLETIONS_CHANGED_KEY) !== historyStamp) {
          throw new Error('Data changed while restoring. Select Restore again.');
        }
        store.replace({ ...data, completions: [] }, generation);
      } else store.replace(data);
      weatherClient.clear(); weatherError = '';
      try { clearAppleWeather(browserStorage); } catch { /* Optional weather cache. */ }
      await setKeepAwake(false); wakeStatus = 'Not active';
      closeDialog(); render(); notice('Backup restored. Timer paused; device permissions are off.');
    } catch (failure) { restoreFeedback.textContent = failure.message; }
    finally { pendingWrites--; }
  }, 'danger-button wide'));
}

function showSetup() {
  openDialog('iPhone setup');
  const list = element('ol', undefined, 'checklist');
  for (const text of [
    'After the site is published with HTTPS, open it in Safari. Tap Share → Add to Home Screen → Add. Launch it from that icon.',
    'Leave it open once with internet access so the offline files can finish downloading. Test offline mode locally before relying on it.',
    'For a timer that rings while the phone is locked, use Apple Clock or the timer Shortcut below. The web timer recovers elapsed time when you return; it cannot guarantee a background alarm.',
    'On iOS 16, keeping an installed web app awake is unreliable. If needed, choose Settings → Display & Brightness → Auto-Lock → Never. Low Power Mode or device management may restrict this. Ambient mode is a dim screen inside this app, not the iOS lock screen.',
    'Create a Shortcut named “Hub Timer”: read Shortcut Input as a Number, then use Start Timer for that many minutes. In Hub Settings, enter Hub Timer as the timer shortcut name. Run it once in Shortcuts and grant the permissions it requests.',
    'Create a Shortcut named “Hub Reminder”: use Shortcut Input as the reminder title, ask for a date/time, then Add New Reminder with an alert. Enter Hub Reminder in Hub Settings. Completion is not synced back to this app.',
    'Create a Shortcut named “Open Hub” with a URL action for your final site address followed by Open URLs. Say “Hey Siri, Open Hub”. Siri opens that URL; the web app does not listen continuously or replace Siri.',
    'For a proactive spoken prompt without a server, configure a time-of-day personal automation in Shortcuts with Speak Text or use native Reminders. iOS may require confirmation for some automations. ChatGPT does not autonomously trigger this app.',
    'Tap Enable sound after launching Hub for its in-app chime. Silent mode, system volume and app suspension can affect audio. Export JSON backups to Files regularly.'
  ]) list.append(element('li', text));
  modalBody.append(list, element('p', 'No account or API key is needed for the app. Weather is optional. Your data is not automatically synced between Safari, Home Screen installations or devices.', 'capability'));
  modalBody.append(link('Apple Shortcuts URL guide ↗', 'https://support.apple.com/guide/shortcuts/apd624386f42/ios'), button('Open settings', settings, 'primary wide'));
}

async function applyWakeLock() {
  try {
    const active = await setKeepAwake(store.state.settings.keepAwake, () => { wakeStatus = 'Released by the device'; });
    wakeStatus = active ? 'Active while visible' : 'Not active';
  } catch (error) { wakeStatus = 'Unavailable'; notice(error.message, true); }
}

function appleWeatherEditor() {
  openDialog('Import Apple Weather');
  const form = element('form', undefined, 'stack');
  form.append(element('p', 'In Shortcuts, use Get Current Weather. Copy three lines: Celsius temperature as a number, condition, and Current Date formatted as ISO 8601. Paste them here.', 'hint'));
  const input = field(form, 'Shortcut output', 'textarea'); input.required = true; input.maxLength = 350;
  const error = formError(form);
  const save = element('button', 'Save weather reading', 'primary'); save.type = 'submit';
  form.append(save); modalBody.append(form);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      saveAppleWeather(browserStorage, input.value);
      weatherClient.clear();
      renderWeather(); closeDialog(); notice('Apple Weather reading saved on this device.');
    } catch (failure) { error.textContent = failure.message; }
  });
}

function renderWeather() {
  const config = store.state.settings;
  $('ambient-conditions').hidden = Boolean(config.weatherDisabled);
  if (config.weatherDisabled) return;
  const location = config.weather ?? DEFAULT_WEATHER_LOCATION;
  const apple = readAppleWeather(browserStorage);
  const cached = weatherClient.cached(location);
  if (apple && (!cached || Date.now() - apple.observedAt < 30 * 60000)) {
    const time = new Date(apple.observedAt).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('ambient-weather').textContent = `${apple.temperature} °C · ${apple.condition}`;
    $('ambient-weather-time').textContent = `Apple Weather · Last reading ${time}`;
    return;
  }
  if (!cached) { $('ambient-weather').textContent = location.label; $('ambient-weather-time').textContent = weatherError || 'Waiting for weather…'; return; }
  $('ambient-weather').textContent = `${Math.round(cached.temperature)}°C · ${weatherDescription(cached.code)} · ${location.label}`;
  const stale = !navigator.onLine || Boolean(weatherError) || Date.now() - cached.fetchedAt >= 30 * 60000;
  const time = new Date(cached.observedAt).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('ambient-weather-time').textContent = `${stale ? 'Last known' : 'Observed'} ${time} · Open-Meteo`;
}
async function refreshWeather() {
  const config = store.state.settings;
  if (config.weatherDisabled || document.hidden || $('ambient').hidden) return;
  const apple = readAppleWeather(browserStorage);
  if (apple && Date.now() - apple.observedAt < 30 * 60000) return;
  const location = config.weather ?? DEFAULT_WEATHER_LOCATION;
  if (!navigator.onLine) { weatherError = 'Offline. Weather will update when connected.'; renderWeather(); return; }
  try { await weatherClient.refresh(location); weatherError = ''; }
  catch { weatherError = 'Weather unavailable. Last-known conditions are kept when available.'; }
  renderWeather();
}
function updateAmbientClock() {
  const now = new Date();
  $('ambient-date').textContent = now.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' });
  $('ambient-time').textContent = now.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false });
}
async function renderAmbientProgress() {
  const request = ++ambientProgressRender;
  const state = store.state, today = dayKey();
  try {
    const completions = await completionsFor(state, today, today, true);
    if (request !== ambientProgressRender || state !== store.state || $('ambient').hidden) return;
    const cards = activityCards(rowsForDate({ ...state, completions }, today, true)).filter(card => card.completionStep);
    const completed = cards.filter(card => card.done).length;
    $('done-count').textContent = completed;
    $('total-count').textContent = ` of ${cards.length} done`;
    $('daily-progress').value = cards.length ? completed / cards.length * 100 : 0;
  } catch {
    if (request !== ambientProgressRender || $('ambient').hidden) return;
    $('done-count').textContent = '—';
    $('total-count').textContent = '';
    $('daily-progress').value = 0;
  }
}
function clearAmbientHandoff() {
  clearTimeout(ambientHandoffTimeout);
  ambientHandoffTimeout = null;
  $('activity-count-in').hidden = true;
}

function enterAmbient(fromCountIn = false) {
  if (modal.open || countIn || !$('ambient').hidden) return false;
  ambientFocus = document.activeElement;
  document.documentElement.classList.add('ambient-open');
  $('ambient').hidden = false; $('shell').inert = true; $('shell').setAttribute('aria-hidden', 'true');
  updateAmbientClock(); renderAmbientProgress(); renderWeather(); $('ambient-dismiss').focus({ preventScroll: true }); refreshWeather();
  if (fromCountIn && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    ambientHandoffTimeout = setTimeout(clearAmbientHandoff, 500);
  } else clearAmbientHandoff();
  return true;
}
function exitAmbient() {
  clearAmbientHandoff();
  document.documentElement.classList.remove('ambient-open');
  $('ambient').hidden = true; $('shell').inert = false; $('shell').removeAttribute('aria-hidden');
  lastInteraction = Date.now();
  if (ambientFocus?.isConnected) ambientFocus.focus(); else $('ambient-open').focus();
}

async function registerOffline() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  let hasController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hasController) updatePending = true;
    hasController = Boolean(navigator.serviceWorker.controller);
  });
  try {
    workerRegistration = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    checkForUpdate();
  } catch { notice('Offline files could not be installed. Keep the app online and try reopening it.', true); }
}

function checkForUpdate() {
  const now = Date.now();
  if (!workerRegistration || !navigator.onLine || now - lastUpdateCheck < 60000) return;
  lastUpdateCheck = now;
  workerRegistration.update().catch(() => {});
}

const { renderSpending, addExpense, importReceipt, countProduct } = createSpendingView({ $, store, commit, element, button, openDialog, closeDialog,
  modal, modalBody, field, choice, check, formError, formatDate, notice });
const syncReceipts = createReceiptSync({ store, commit, notice });
const activityAlarms = createActivityAlarms({ $, store, readCompletions: completionsFor, storage: browserStorage,
  canOpen: () => !modal.open && !countIn });
function recoverAlarmSound() {
  if (store.state.settings.alarmSound !== false && !audioReady()) {
    enableActivityAlarmAudio().then(activityAlarms.trySound).catch(() => {});
  }
}
document.addEventListener('click', recoverAlarmSound, { capture: true });
document.addEventListener('keydown', recoverAlarmSound, { capture: true });
const navigationIcons = { today: 'today', calendar: 'calendar', insights: 'stats', lists: 'checklist', spending: 'wallet' };
document.querySelectorAll('[data-view]').forEach(node => {
  node.prepend(icon(navigationIcons[node.dataset.view]));
  node.addEventListener('click', () => navigate(node.dataset.view));
});
$('day-prev').addEventListener('click', () => moveActivityDay(-1));
$('day-next').addEventListener('click', () => moveActivityDay(1));
$('activity-pending-toggle').addEventListener('click', () => showActivityStatus(false));
$('activity-done-toggle').addEventListener('click', () => showActivityStatus(true));
$('calendar-today').addEventListener('click', () => { calendarDate = dayKey(); renderCalendar(); });
$('calendar-prev').addEventListener('click', () => moveCalendarMonth(-1));
$('calendar-next').addEventListener('click', () => moveCalendarMonth(1));
$('calendar-banner').addEventListener('click', () => {
  lastInteraction = Date.now();
  const event = nextCalendarEvent(store.state);
  if (!event) return;
  calendarDate = event.date;
  navigate('calendar', true);
});
$('list-add').addEventListener('click', () => checklistEditor());
$('settings-open').addEventListener('click', () => settings());
$('setup-open').addEventListener('click', showSetup);
$('modal-close').addEventListener('click', closeDialog);
modal.addEventListener('close', () => {
  lastInteraction = Date.now();
  if (previousFocus?.isConnected) previousFocus.focus();
  openPreparedRoutine();
});
$('ambient-open').addEventListener('click', () => enterAmbient());
$('ambient-dismiss').addEventListener('click', () => {
  exitAmbient();
  if (view !== 'today') navigate('today');
});
$('ambient').addEventListener('keydown', event => { if (event.key === 'Escape') exitAmbient(); });
$('activity-count-in').addEventListener('keydown', event => { if (event.key === 'Escape') cancelCountIn(); });
$('timer-pause').addEventListener('click', () => { if (store.state.timer) changeTimerState(store.state.timer.id); });
$('timer-finish').addEventListener('click', () => { if (store.state.timer) stopTimer(store.state.timer.id); });
$('timer-discard').addEventListener('click', () => {
  if (confirm('Discard this timer and its unsaved focus time?')) commit(next => { next.timer = null; }, 'Timer discarded.');
});
for (const name of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(name, () => { lastInteraction = Date.now(); }, { passive: true, capture: true });
window.addEventListener('storage', event => {
  if (event.key === COMPLETIONS_CHANGED_KEY) { activityAlarms.invalidate(); render(); return; }
  if (event.key !== (store.generation || history ? INDEXED_STATE_KEY : STORAGE_KEY) && event.key !== null) return;
  const oldWeather = JSON.stringify(store.state.settings.weather);
  store.reload();
  if (oldWeather !== JSON.stringify(store.state.settings.weather)) { weatherClient.clear(); weatherError = ''; refreshWeather(); }
  render(); notice('Data changed in another window. Open forms are kept; review changes before saving.');
});
window.addEventListener('online', () => { render(); refreshWeather(); checkForUpdate(); syncReceipts(); });
window.addEventListener('hashchange', openPreparedRoutine);
window.addEventListener('offline', () => { render(); renderWeather(); });
window.addEventListener('pageshow', () => { tick(); refreshWeather(); checkForUpdate(); syncReceipts(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelCountIn(); activityAlarms.pauseSound(); }
  else {
    if (store.state.settings.alarmSound !== false) resumeActivityAlarmAudio();
    activityAlarms.invalidate(); lastInteraction = Date.now(); tick(); render(); applyWakeLock(); refreshWeather(); checkForUpdate(); syncReceipts();
  }
});

if (!store.fault && (!store.state.weeklyRoutineInstalled || !store.state.dailyBasicsInstalled || !store.state.mealRoutineInstalled || !store.state.mealCompletionInstalled || !store.state.mealPrepInstalled || !store.state.dailyAcademiesInstalled || !store.state.dailyLearningInstalled)) {
  let added = 0;
  if (commit(next => {
    added = installWeeklyRoutine(next) + installMealRoutine(next) + installMealPrep(next) + installAcademyRoutine(next) + installDailyLearning(next);
    enableMealCompletion(next);
  }, '') && added) {
    notice('Your routine is ready.');
  }
} else render();
openPreparedRoutine();
repairIPhoneRotationZoom();
tick(); registerOffline(); refreshWeather(); syncReceipts();
if (store.state.settings.keepAwake) applyWakeLock();
setInterval(() => { if (!document.hidden) tick(); }, 1000);
setInterval(() => {
  if (document.hidden) return;
  checkForUpdate();
  syncReceipts();
  if (!$('ambient').hidden) { renderWeather(); refreshWeather(); }
}, 60000);
