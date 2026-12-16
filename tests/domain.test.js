// Prepared for the user's local computer only. No CI or hosted execution.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addBirthdays, addRoutinePlan, applyTimedRoutinePlan, birthdayDate, birthdayMessages, calendarFamilyPayments, calendarMonthDays, hasSharedActivity, nextCalendarEvent, dayKey, addDays, installMealRoutine, installWeeklyRoutine, startActivityTimer, timeAtEnd, validDay, saveActivity, isDue, rowsForDate, toggleCompletion,
  toggleArchive, makeCompletion, createTimer, elapsedMs, pauseTimer, resumeTimer, finishTimer, activityTimeTotals, monthlyCompletionCounts, periodStats, enableMealCompletion, installMealPrep, installAcademyRoutine, installDailyLearning, dueActivityAlarms, tracksCompletion } from '../docs/src/domain.js';
import { decodeBackup, emptyState, encodeBackup, parseBirthdayList, parseContactBirthdays, parseRoutinePlan, validateState } from '../docs/src/schema.js';

const stamp = (date, time = '12:00:00') => new Date(`${date}T${time}`).getTime();

test('Give Gasto uses the same recurring records in Activities and Calendar and recognizes earlier imports', () => {
  const state = emptyState();
  for (const day of ['15', '30']) {
    saveActivity(state, { title: 'Give Gasto', details: '', category: 'Personal', frequency: 'monthly',
      startDate: `2027-01-${day}`, minutes: 5 }, undefined, '2027-01-01');
  }
  const restored = decodeBackup(encodeBackup(state));
  for (const date of ['2027-02-15', '2027-02-28', '2027-03-30', '2028-02-29']) {
    assert.equal(rowsForDate(restored, date).length, 1);
    assert.equal(calendarFamilyPayments(restored.activities, date).title, 'Give Gasto');
  }
  assert.equal(calendarFamilyPayments(restored.activities, '2027-03-31'), undefined);
  assert.equal(nextCalendarEvent(restored, '2027-02-16').date, '2027-02-28');
  assert.ok(hasSharedActivity(restored.activities, { id: 'shared-15', title: ' give  gasto ', date: '2027-02-15', frequency: 'monthly' }));
  assert.equal(hasSharedActivity(restored.activities.slice(0, 1),
    { id: 'shared-30', title: 'Give Gasto', date: '2027-01-30', frequency: 'monthly' }), false);
});

test('activity time uses recorded dates, a Monday start, and stable activity IDs', () => {
  const state = {
    activities: [{ id: 'reading', title: 'Reading', category: 'Learning' }, { id: 'other', title: 'Reading', category: 'Personal' }],
    sessions: [
      { activityId: 'reading', date: '2025-12-28', durationMs: 60000 },
      { activityId: 'reading', date: '2025-12-29', title: 'Read', durationMs: 900000 },
      { activityId: 'reading', date: '2026-01-01', durationMs: 900000 },
      { activityId: 'reading', date: '2026-01-02', durationMs: 900000 },
      { activityId: 'other', date: '2026-01-02', durationMs: 60000 },
      { activityId: 'reading', date: '2026-01-03', durationMs: 60000 }
    ]
  };
  assert.deepEqual(activityTimeTotals(state, 'week', '2026-01-02').map(item => [item.title, item.durationMs]),
    [['Reading', 2700000], ['Reading', 60000]]);
  assert.equal(activityTimeTotals(state, 'month', '2026-01-02')[0].durationMs, 1800000);
  assert.equal(activityTimeTotals(state, 'year', '2026-01-02')[0].durationMs, 1800000);
});

test('monthly completion bars include zero days and use the local completion date', () => {
  const bars = monthlyCompletionCounts([
    { date: '2028-01-10', completedAt: stamp('2028-02-02', '00:15:00') },
    { date: '2028-02-02', completedAt: stamp('2028-02-02') },
    { date: '2028-02-29', completedAt: stamp('2028-03-01') }
  ], '2028-02');
  assert.equal(bars.length, 29);
  assert.deepEqual(bars[1], { date: '2028-02-02', done: 2 });
  assert.deepEqual(bars[28], { date: '2028-02-29', done: 0 });
});

test('time totals use the planned duration only for completions with no measured time', () => {
  const state = emptyState();
  const scheduled = '2026-12-06', today = '2026-12-08';
  saveActivity(state, { title: 'Reading', details: '', category: 'Learning', frequency: 'daily',
    startDate: scheduled, minutes: 20 }, undefined, scheduled, stamp(scheduled));
  const [activity] = state.activities;
  const historical = makeCompletion(activity, scheduled, stamp(today));
  delete historical.plannedMinutes;
  state.completions.push(historical, makeCompletion(activity, '2026-12-07', stamp(today), true),
    makeCompletion(activity, today, stamp(today)));
  state.timer = createTimer(activity, '2026-12-07', 20, stamp('2026-12-07'));
  finishTimer(state, stamp('2026-12-07', '12:05:00'));
  state.timer = createTimer(activity, today, 20, stamp(today));
  finishTimer(state, stamp(today, '12:07:00'));
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(restored.completions.at(-1).plannedMinutes, 20);
  assert.equal(restored.completions[1].timerUsed, true);
  assert.equal(activityTimeTotals(restored, 'week', today)[0].durationMs, 32 * 60000);
  assert.equal(periodStats(restored, 'day', today, today).minutes, 27);
  assert.equal(periodStats(restored, 'month', today, today).minutes, 32);
  toggleCompletion(restored, activity.id, scheduled, stamp(today));
  assert.equal(activityTimeTotals(restored, 'year', today)[0].durationMs, 12 * 60000);
});
test('activity alarms offer two postponements and stop at the scheduled time', () => {
  const date = '2026-12-09';
  const state = emptyState();
  installMealRoutine(state, date);
  installMealPrep(state, date);
  const alarmsAt = time => dueActivityAlarms(state.activities, new Date(`${date}T${time}:00`));
  assert.deepEqual(alarmsAt('10:14'), []);
  for (const [index, time] of ['10:15', '10:20', '10:25'].entries()) {
    const [alarm] = alarmsAt(time);
    assert.equal(alarm.title, 'Breakfast');
    assert.equal(new Date(alarm.startsAt).getHours(), 10);
    assert.equal(new Date(alarm.startsAt).getMinutes(), 30);
    assert.equal(alarm.attempt, index);
    assert.equal(alarm.nextAt, index === 2 ? null : stamp(date, index === 0 ? '10:20:00' : '10:25:00'));
  }
  assert.equal(alarmsAt('10:30').length, 0);
  assert.deepEqual(alarmsAt('10:45'), []);
});

test('early-morning alarms can begin the previous evening', () => {
  const state = emptyState(), date = '2026-12-09';
  saveActivity(state, { title: 'Early activity', category: 'Personal', details: '', frequency: 'once',
    startDate: '2026-12-10', startTime: '00:05', minutes: 15 }, undefined, date);
  const [alarm] = dueActivityAlarms(state.activities, new Date(`${date}T23:50:00`));
  assert.equal(alarm.date, '2026-12-10');
  assert.equal(alarm.attempt, 0);
});
test('switching to Japanese keeps the schedule and history and adds one daily audiobook block', () => {
  const before = '2026-12-08', today = '2026-12-09';
  const state = emptyState();
  saveActivity(state, { title: 'Practice English', category: 'Learning', details: '', frequency: 'daily',
    startDate: before, startTime: '09:30', minutes: 30 }, undefined, before);
  const original = state.activities[0];
  toggleCompletion(state, original.id, before, stamp(before));
  assert.equal(installDailyLearning(state, today), 1);
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(installDailyLearning(restored, today), 0);
  assert.equal(restored.activities[0].title, 'Practice Japanese');
  assert.equal(restored.activities[0].id, original.id);
  assert.equal(restored.activities[0].schedules[0].startTime, '09:30');
  assert.equal(restored.completions[0].title, 'Practice English');
  const audiobook = restored.activities[1];
  assert.equal(audiobook.title, 'Listen to audiobook');
  assert.equal(audiobook.schedules[0].minutes, 15);
  assert.ok(isDue(audiobook, today) && isDue(audiobook, addDays(today, 1)));
});
test('academies get 30 minutes each day and job search gets one hour daily', () => {
  const today = '2026-12-09';
  const state = emptyState();
  installMealRoutine(state, today);
  installMealPrep(state, today);
  saveActivity(state, { title: 'Project block', category: 'Projects', details: '', frequency: 'weekly',
    startDate: today, startTime: '16:00', minutes: 60 }, undefined, today);
  assert.equal(installAcademyRoutine(state, today), 3);
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(installAcademyRoutine(restored, today), 0);
  const learning = restored.activities.filter(activity => activity.category === 'Learning');
  for (const title of ['Claude Academy', 'OpenAI Academy']) {
    const sessions = learning.filter(activity => activity.title === title);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].schedules[0].frequency, 'daily');
    assert.equal(sessions[0].schedules[0].minutes, 30);
    assert.ok(isDue(sessions[0], today) && isDue(sessions[0], addDays(today, 1)));
  }
  assert.notEqual(learning[0].schedules[0].startTime, '16:00');
  const job = restored.activities.find(item => item.title === 'Look for a job');
  assert.equal(job.schedules[0].minutes, 60);
  assert.ok(isDue(job, today) && isDue(job, addDays(today, 1)));
});
test('upgrading the academy routine preserves prior occurrences and retires the old second session', () => {
  const state = emptyState(), before = '2026-12-02', today = '2026-12-09';
  state.academyRoutineInstalled = true;
  for (const startDate of [before, '2026-12-04']) {
    saveActivity(state, { title: 'Claude Academy', category: 'Learning', details: '', frequency: 'weekly',
      startDate, startTime: '16:00', minutes: 60 }, undefined, before);
  }
  const [primary, secondary] = state.activities;
  installAcademyRoutine(state, today);
  assert.deepEqual(primary.schedules.map(schedule => schedule.minutes), [60, 30]);
  assert.ok(isDue(secondary, '2026-12-04'));
  assert.ok(!isDue(secondary, '2026-12-11'));
});
test('meal prep starts before the saved meals and only adds new occurrences from installation', () => {
  const yesterday = '2026-12-07', today = '2026-12-08';
  const state = emptyState();
  installMealRoutine(state, yesterday);
  const dinner = state.activities.find(item => item.title === 'Dinner');
  saveActivity(state, { ...dinner, ...dinner.schedules[0], startTime: '20:00' }, dinner.id, today);
  assert.equal(installMealPrep(state, today), 2);
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(installMealPrep(restored, today), 0);
  const prep = date => rowsForDate(restored, date).filter(row => /^Cook /.test(row.activity.title));
  assert.equal(prep(yesterday).length, 0);
  assert.deepEqual(prep(today).map(row => [row.activity.title, row.schedule.startTime, row.schedule.minutes]),
    [['Cook breakfast', '10:30', 25], ['Cook dinner', '19:30', 25]]);
  assert.equal(prep(addDays(today, 1)).length, 2);
  startActivityTimer(restored, prep(today)[0].activity.id, today, today, stamp(today));
  assert.equal(restored.timer.targetMs, 25 * 60000);
});

test('daily chart categories split completed and planned activities within today', () => {
  const today = '2026-12-08', yesterday = '2026-12-07';
  const { state, activity } = fixture('daily', yesterday);
  installMealRoutine(state, yesterday);
  enableMealCompletion(state, yesterday);
  const dinner = state.activities.find(item => item.title === 'Dinner');
  toggleCompletion(state, activity.id, yesterday, stamp(yesterday));
  toggleCompletion(state, dinner.id, today, stamp(today));
  const stats = periodStats(state, 'day', today, today);
  assert.equal(stats.buckets.length, 1);
  assert.equal(stats.done, 1);
  assert.equal(stats.due, 4);
  assert.deepEqual(stats.categories.filter(entry => entry.due), [
    { category: 'Learning', due: 1, done: 0 }, { category: 'Home', due: 3, done: 1 }
  ]);
});

test('installed meals can be completed without starting a timer or changing past totals', () => {
  const yesterday = '2026-12-07';
  const today = '2026-12-08';
  const state = emptyState();
  installMealRoutine(state, yesterday);
  enableMealCompletion(state, today);
  const restored = decodeBackup(encodeBackup(state));
  const meals = rowsForDate(restored, today).filter(row => row.schedule.protected);
  assert.equal(meals.length, 3);
  assert.ok(meals.every(tracksCompletion));
  assert.equal(rowsForDate(restored, yesterday).filter(row => row.schedule.protected && tracksCompletion(row)).length, 0);
  const lunch = meals.find(row => row.activity.title === 'Lunch');
  toggleCompletion(restored, lunch.activity.id, today, stamp(today));
  assert.equal(periodStats(restored, 'month', today.slice(0, 7), today).done, 1);
  const cook = rowsForDate(restored, today).find(row => row.activity.title === 'Cook');
  toggleCompletion(restored, cook.activity.id, today, stamp(today));
  assert.equal(periodStats(restored, 'month', today.slice(0, 7), today).done, 1);
  assert.throws(() => startActivityTimer(restored, lunch.activity.id, today, today, stamp(today)), /no longer available/);
});

function fixture(frequency = 'daily', startDate = '2026-12-01') {
  const state = emptyState();
  saveActivity(state, { title: 'Read', details: '', category: 'Learning', frequency, startDate, minutes: 15 }, undefined, startDate, stamp(startDate));
  return { state, activity: state.activities[0] };
}

test('calendar operations handle leap days and month/year boundaries in local time', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(validDay('2026-02-29'), false);
  assert.equal(validDay('2024-02-29'), true);
  assert.equal(dayKey(new Date(2026, 11, 7, 0, 1)), '2026-12-07');
});

test('weekly scheduling respects the first date and weekday without generating extra occurrences', () => {
  const { activity } = fixture('weekly');
  assert.equal(isDue(activity, '2026-11-24'), false);
  assert.equal(isDue(activity, '2026-12-01'), true);
  assert.equal(isDue(activity, '2026-12-07'), false);
  assert.equal(isDue(activity, '2026-12-08'), true);
});

test('birthday messages survive date changes, duplicate imports and backup restoration', () => {
  const state = emptyState();
  const entry = parseBirthdayList('2026-12-08 | Test contact');
  addBirthdays(state, entry, '2026-12-07');
  addBirthdays(state, entry, '2026-12-10');
  assert.equal(birthdayMessages(state.birthdays, '2026-12-07')[0].date, '2026-12-08');
  assert.equal(birthdayMessages(state.birthdays, '2026-12-11')[0].date, '2026-12-08');
  state.birthdays[0].dismissedThrough = '2026-12-08';
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(birthdayMessages(restored.birthdays, '2026-12-11').length, 0);
  assert.equal(birthdayMessages(restored.birthdays, '2027-12-08')[0].date, '2027-12-08');
});

test('birthdays appear five days ahead across the year boundary', () => {
  const state = emptyState();
  addBirthdays(state, parseBirthdayList('2027-01-02 | Test contact'), '2026-12-20');
  assert.equal(birthdayMessages(state.birthdays, '2026-12-27').length, 0);
  assert.equal(birthdayMessages(state.birthdays, '2026-12-28')[0].date, '2027-01-02');
  assert.equal(birthdayDate({ monthDay: '02-29' }, 2027), '2027-02-28');
});

test('the month view aligns calendar days to a Monday-first week', () => {
  const days = calendarMonthDays('2027-01');
  assert.deepEqual(days.slice(0, 5), [null, null, null, null, '2027-01-01']);
  assert.equal(days.at(-1), '2027-01-31');
  assert.equal(calendarMonthDays('2028-02').at(-1), '2028-02-29');
});

test('the header chooses the next calendar entry and drops elapsed days at local midnight', () => {
  const state = emptyState();
  addBirthdays(state, [{ name: 'Past birthday', monthDay: '12-13' }, { name: 'Same-day birthday', monthDay: '12-18' }], '2026-12-01');
  state.calendarEvents = [
    { id: 'past', date: '2026-12-14', title: 'Past appointment' },
    { id: 'future', date: '2026-12-18', title: 'Future appointment' }
  ];
  assert.equal(nextCalendarEvent(state, '2026-12-13').title, 'Past birthday');
  assert.equal(nextCalendarEvent(state, '2026-12-15').title, 'Future appointment');
  assert.equal(nextCalendarEvent(state, '2026-12-18').title, 'Future appointment');
  assert.equal(nextCalendarEvent(state, '2026-12-19').date, '2027-12-13');
  state.calendarEvents[1].date = '2026-12-25';
  assert.equal(nextCalendarEvent(state, '2026-12-15').title, 'Same-day birthday');
  state.calendarEvents = [];
  assert.equal(nextCalendarEvent(state, '2026-12-19').date, '2027-12-13');
  assert.equal(nextCalendarEvent(emptyState(), '2026-12-15'), undefined);
});

test('the header uses the calendar leap-day rule and respects dismissed birthday occurrences', () => {
  const state = emptyState();
  addBirthdays(state, [{ name: 'Leap birthday', monthDay: '02-29' }], '2026-12-01');
  assert.equal(nextCalendarEvent(state, '2026-12-31').date, '2027-02-28');
  state.birthdays[0].dismissedThrough = '2027-02-28';
  assert.equal(nextCalendarEvent(state, '2027-02-28').date, '2028-02-29');
});

test('routine imports keep separate weekdays and skip duplicates', () => {
  const state = emptyState();
  const plan = parseRoutinePlan('Mon | 120 | Projects | Focus block\nThu | 120 | Projects | Focus block');
  assert.equal(addRoutinePlan(state, plan, '2026-12-07'), 2);
  assert.equal(addRoutinePlan(state, plan, '2026-12-08'), 0);
  assert.equal(rowsForDate(state, '2026-12-10').length, 1);
  assert.equal(rowsForDate(state, '2026-12-11').length, 0);
});

test('a timed plan replaces matching schedules, keeps identity, and supports two sessions on a day', () => {
  const state = emptyState(), today = '2026-12-07';
  addRoutinePlan(state, parseRoutinePlan('Mon | 120 | Projects | Focus block'), today);
  const [original] = state.activities;
  const plan = parseRoutinePlan('Mon 16:00 | 120 | Projects | Focus block\nMon 20:00 | 60 | Projects | Focus block');
  applyTimedRoutinePlan(state, plan, today);
  applyTimedRoutinePlan(state, plan, today);
  const restored = decodeBackup(encodeBackup(state));
  const rows = rowsForDate(restored, today);
  assert.equal(rows[0].activity.id, original.id);
  assert.deepEqual(rows.map(row => [row.schedule.startTime, row.schedule.minutes]), [['16:00', 120], ['20:00', 60]]);
});

test('tapping a different activity records elapsed time before starting its countdown', () => {
  const today = '2026-12-07', now = stamp(today);
  const { state, activity } = fixture('daily', today);
  saveActivity(state, { title: 'Walk', details: '', category: 'Health', frequency: 'daily',
    startDate: today, minutes: 25 }, undefined, today, now);
  const second = state.activities[1];
  startActivityTimer(state, activity.id, today, today, now);
  const id = state.timer.id;
  startActivityTimer(state, activity.id, today, today, now + 1000);
  assert.equal(state.timer.id, id);
  startActivityTimer(state, second.id, today, today, now + 30000);
  assert.equal(state.sessions[0].durationMs, 30000);
  assert.equal(state.timer.targetMs, 25 * 60000);
});

test('the weekly routine is installed once and preserves existing activities', () => {
  const { state, activity } = fixture();
  assert.equal(installWeeklyRoutine(state, '2026-12-07'), 7);
  assert.equal(state.activities.filter(item => item.title === 'Read').length, 1);
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(installWeeklyRoutine(restored, '2026-12-08'), 0);
  assert.equal(restored.activities[0].id, activity.id);
  const minutes = restored.activities.filter(item => item.category === 'Projects')
    .reduce((sum, item) => sum + item.schedules[0].minutes, 0);
  assert.equal(minutes, 480);
});

test('installing the daily additions on an existing routine adds only walking and reading', () => {
  const state = emptyState();
  state.weeklyRoutineInstalled = true;
  assert.equal(installWeeklyRoutine(state, '2026-12-07'), 2);
  const rows = rowsForDate(state, '2026-12-08');
  assert.deepEqual(rows.map(row => [row.activity.title, row.schedule.minutes]), [['Go for a walk', 25], ['Read', 15]]);
  assert.equal(installWeeklyRoutine(validateState(state), '2026-12-08'), 0);
});

test('meal windows appear on the agenda without counting toward activity progress', () => {
  const state = emptyState(), today = '2026-12-07';
  addRoutinePlan(state, parseRoutinePlan('Daily | 35 | Home | Cook'), today);
  const [original] = state.activities;
  assert.equal(installMealRoutine(state, today), 3);
  const restored = decodeBackup(encodeBackup(state));
  assert.equal(installMealRoutine(restored, today), 0);
  const rows = rowsForDate(restored, today);
  assert.deepEqual(rows.map(row => [row.activity.title, row.schedule.startTime]), [
    ['Breakfast', '11:00'], ['Cook', '13:05'], ['Lunch', '14:00'], ['Dinner', '19:00']
  ]);
  assert.equal(rows[1].activity.id, original.id);
  assert.equal(periodStats(restored, 'month', '2026-12-01', today).due, 1);
  assert.throws(() => startActivityTimer(restored, rows[0].activity.id, today, today, stamp(today)), /no longer available/);
  assert.equal(timeAtEnd('23:40', 45), '00:25');
});

test('Apple Contacts exports retain only names and full or yearless birthday dates', () => {
  const input = [
    'BEGIN:VCARD', 'FN:Test Contact', 'BDAY;X-APPLE-OMIT-YEAR=1604:1604-02-29', 'TEL:0000', 'END:VCARD',
    'BEGIN:VCARD', 'FN:Second', '  Contact', 'BDAY:--0523', 'END:VCARD',
    'BEGIN:VCARD', 'FN:No Birthday', 'END:VCARD'
  ].join('\r\n');
  assert.deepEqual(parseContactBirthdays(input), [
    { name: 'Test Contact', monthDay: '02-29' },
    { name: 'Second Contact', monthDay: '05-23' }
  ]);
});

test('an interval follows calendar days across a DST boundary and includes its end date', () => {
  const state = emptyState();
  const start = '2026-03-06';
  saveActivity(state, { title: 'Routine', details: '', category: 'Home', frequency: 'interval',
    intervalDays: 3, startDate: start, endDate: '2026-03-12', minutes: 10 }, undefined, start, stamp(start));
  const [activity] = state.activities;
  assert.equal(isDue(activity, '2026-03-03'), false);
  assert.equal(isDue(activity, '2026-03-06'), true);
  assert.equal(isDue(activity, '2026-03-08'), false);
  assert.equal(isDue(activity, '2026-03-09'), true);
  assert.equal(isDue(activity, '2026-03-12'), true);
  assert.equal(isDue(activity, '2026-03-15'), false);
  assert.equal(periodStats(state, 'month', '2026-03-01', '2026-03-15').due, 3);
});

test('an overdue one-off retains its original occurrence and completion removes carry-over', () => {
  const { state, activity } = fixture('once');
  const rows = rowsForDate(state, '2026-12-07', true);
  assert.equal(rows.length, 1); assert.equal(rows[0].date, '2026-12-01');
  assert.equal(rows[0].overdue, true);
  toggleCompletion(state, activity.id, rows[0].date, stamp('2026-12-07'));
  assert.equal(rowsForDate(state, '2026-12-07', true).length, 0);
  assert.equal(periodStats(state, 'month', '2026-12-01', '2026-12-07').done, 1);
});

test('editing recurrence keeps historical expectations and overwrites only same-day revisions', () => {
  const { state, activity } = fixture();
  const fields = { title: 'Read', details: '', category: 'Learning', frequency: 'weekly', startDate: '2026-12-07', minutes: 20 };
  saveActivity(state, fields, activity.id, '2026-12-07');
  assert.equal(isDue(activity, '2026-12-06'), true);
  assert.equal(isDue(activity, '2026-12-08'), false);
  saveActivity(state, { ...fields, minutes: 25 }, activity.id, '2026-12-07');
  assert.equal(activity.schedules.length, 2);
  assert.equal(validateState(state).activities[0].schedules[1].minutes, 25);
});

test('changing only a title preserves an overdue one-off and schedule history', () => {
  const { state, activity } = fixture('once');
  saveActivity(state, { title: 'Read a chapter', details: '', category: 'Learning', frequency: 'once', startDate: '2026-12-01', minutes: 15 }, activity.id, '2026-12-07');
  assert.equal(activity.schedules.length, 1);
  assert.equal(rowsForDate(state, '2026-12-07', true)[0].activity.title, 'Read a chapter');
});

test('archive and restore preserve the gap in historical denominators', () => {
  const { state, activity } = fixture();
  toggleArchive(state, activity.id, '2026-12-03');
  assert.equal(isDue(activity, '2026-12-02'), true);
  assert.equal(isDue(activity, '2026-12-03'), false);
  toggleArchive(state, activity.id, '2026-12-06');
  assert.equal(isDue(activity, '2026-12-04'), false);
  assert.equal(isDue(activity, '2026-12-06'), true);
  assert.equal(periodStats(state, 'month', '2026-12-01', '2026-12-07').due, 4);
  validateState(state);
});

test('a completion on the archive date remains in the history', () => {
  const { state, activity } = fixture();
  toggleCompletion(state, activity.id, '2026-12-03', stamp('2026-12-03'));
  toggleArchive(state, activity.id, '2026-12-03');
  const stats = periodStats(state, 'month', '2026-12-01', '2026-12-07');
  assert.equal(stats.due, 3); assert.equal(stats.done, 1);
});

test('restoring a one-off skipped during archive schedules it for the restoration day', () => {
  const { state, activity } = fixture('once', '2026-12-05');
  toggleArchive(state, activity.id, '2026-12-05');
  toggleArchive(state, activity.id, '2026-12-07');
  assert.equal(isDue(activity, '2026-12-05'), false);
  assert.equal(rowsForDate(state, '2026-12-07', true)[0].date, '2026-12-07');
  validateState(state);
});

test('suspension and reload recover elapsed time and cap it at the target', () => {
  const { activity } = fixture();
  const start = stamp('2026-12-07');
  const timer = createTimer(activity, '2026-12-07', 15, start);
  const reloaded = JSON.parse(JSON.stringify(timer));
  assert.equal(elapsedMs(reloaded, start + 5 * 60000), 5 * 60000);
  assert.equal(elapsedMs(reloaded, start + 5 * 86400000), 15 * 60000);
});

test('pausing excludes the gap and finishing is idempotent', () => {
  const { state, activity } = fixture();
  const start = stamp('2026-12-07');
  state.timer = createTimer(activity, '2026-12-07', 15, start);
  pauseTimer(state.timer, start + 2 * 60000);
  resumeTimer(state.timer, start + 12 * 60000);
  finishTimer(state, start + 15 * 60000);
  finishTimer(state, start + 16 * 60000);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].durationMs, 5 * 60000);
  validateState(state);
});

test('a capped session crossing midnight splits into the correct local days', () => {
  const { state, activity } = fixture();
  const start = stamp('2026-12-07', '23:55:00');
  state.timer = createTimer(activity, '2026-12-07', 15, start);
  finishTimer(state, start + 60 * 60000);
  assert.deepEqual(state.sessions.map(item => [item.date, item.durationMs]), [
    ['2026-12-07', 5 * 60000], ['2026-12-08', 10 * 60000]
  ]);
  assert.equal(periodStats(state, 'month', '2026-12-01', '2026-12-08').minutes, 15);
  validateState(state);
});

test('clock rollback cannot create negative elapsed time or overlapping resumed intervals', () => {
  const { activity } = fixture(); const start = stamp('2026-12-07');
  const timer = createTimer(activity, '2026-12-07', 15, start);
  assert.equal(elapsedMs(timer, start - 60000), 0);
  pauseTimer(timer, start + 60000);
  assert.throws(() => resumeTimer(timer, start), /clock moved backwards/);
});

test('future schedules do not count towards progress before their start date', () => {
  const { state } = fixture('daily', '2026-12-20');
  assert.equal(periodStats(state, 'month', '2026-12-01', '2026-12-07').due, 0);
  assert.equal(rowsForDate(state, '2026-12-07', true).length, 0);
});


test('a future timetable appears before its effective date without interrupting an older timer', () => {
  const state = emptyState(), today = '2026-12-11', monday = '2026-12-14';
  addRoutinePlan(state, parseRoutinePlan('Daily | 30 | Learning | Practice Japanese'), today);
  const original = state.activities[0];
  state.timer = createTimer(original, today, 30, stamp(today));
  const timerId = state.timer.id;
  applyTimedRoutinePlan(state, parseRoutinePlan('Mon 08:30 | 30 | Learning | Practice Japanese\nWed 08:30 | 30 | Learning | Practice Japanese\nMon 15:00 | 150 | Projects | Betting focus block'), monday);
  const restored = validateState(state);
  assert.equal(restored.timer.id, timerId);
  assert.equal(rowsForDate(restored, today)[0].schedule.startTime, undefined);
  assert.deepEqual(rowsForDate(restored, monday).map(row => [row.activity.title, row.schedule.startTime, row.schedule.minutes]), [['Practice Japanese', '08:30', 30], ['Betting focus block', '15:00', 150]]);
  assert.equal(rowsForDate(restored, '2026-12-15').length, 0);
});


test('monthly activities follow their calendar day, clamping short months without drifting', () => {
  const state = emptyState();
  for (const startDate of ['2026-12-30', '2027-01-15']) {
    saveActivity(state, { title: 'Monthly activity', details: '', category: 'Personal', frequency: 'monthly',
      startDate, minutes: 5 }, undefined, startDate, stamp(startDate));
  }
  const [late, mid] = decodeBackup(encodeBackup(state)).activities;
  for (const date of ['2026-12-30', '2027-01-30', '2027-02-28', '2027-03-30', '2028-02-29']) assert.equal(isDue(late, date), true, date);
  for (const date of ['2026-11-30', '2027-01-31', '2027-02-27', '2027-03-28']) assert.equal(isDue(late, date), false, date);
  for (const date of ['2027-01-15', '2027-02-15', '2027-03-15']) assert.equal(isDue(mid, date), true, date);
  assert.equal(isDue(mid, '2026-12-15'), false);
  assert.equal(isDue(mid, '2027-02-28'), false);
});
