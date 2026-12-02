/* Builds realistic sample data (relative to today) so the app can be explored before entering real data. */
(function () {
  'use strict';
  const HB = (window.HB = window.HB || {});
  const U = HB.utils;

  // [calendar month, category, description, Avery $min-max, Jordan $min-max]
  const TEMPLATES = [
    [1, 'cat_ice', 'Extra ice time', [60, 110], [40, 70]],
    [2, 'cat_tournaments', 'Provincial championship entry', [400, 600], null],
    [2, 'cat_travel', 'Travel & hotel - championships', [450, 700], null],
    [3, 'cat_other', 'Team photos & year-end banquet', [45, 85], [40, 70]],
    [4, 'cat_training', 'Spring development camp', [350, 500], [250, 350]],
    [5, 'cat_equipment', 'Gloves & shin pads', [140, 220], [110, 170]],
    [6, 'cat_ice', 'Summer stick & puck', [30, 60], [30, 50]],
    [7, 'cat_training', 'Summer hockey camp', [500, 650], [420, 560]],
    [8, 'cat_registration', 'Season registration', null, [650, 820]],
    [9, 'cat_equipment', 'New skates', [550, 720], [180, 260]],
    [9, 'cat_apparel', 'Team jacket & track suit', [95, 140], [85, 120]],
    [10, 'cat_tournaments', 'Fall Classic tournament', [350, 450], [200, 260]],
    [10, 'cat_travel', 'Hotel - Fall Classic', [300, 420], null],
    [11, 'cat_equipment', 'Hockey stick', [220, 330], [80, 120]],
    [12, 'cat_tournaments', 'Holiday tournament', [250, 400], [180, 260]],
    [12, 'cat_travel', 'Hotel & meals - holiday tournament', [280, 520], [240, 380]],
  ];
  const SHARPENING_MONTHS = [1, 2, 3, 9, 10, 11, 12];

  function build(settings) {
    const today = U.todayISO();
    const t = U.parseISO(today);
    const sm = (settings && settings.seasonStartMonth) || 1;
    const cur = U.periodOf(today, sm);
    const rand = U.seededRandom(20240917);
    const between = (min, max) => min + rand() * (max - min);
    const created = new Date().toISOString();

    const avery = {
      id: 'player_sample_avery',
      name: 'Avery',
      number: '17',
      team: 'U13 AA Lightning',
      color: '#2563eb',
      notes: 'Sample player - feel free to edit or delete.',
      budgets: { [cur - 2]: 650000, [cur - 1]: 720000, [cur]: 800000 },
      createdAt: created,
    };
    const jordan = {
      id: 'player_sample_jordan',
      name: 'Jordan',
      number: '4',
      team: 'U10 A Hawks',
      color: '#dc2626',
      notes: 'Sample player - feel free to edit or delete.',
      budgets: { [cur - 2]: 300000, [cur - 1]: 350000, [cur]: 400000 },
      createdAt: created,
    };

    const expenses = [];
    const add = (player, date, dollars, categoryId, description) => {
      if (date > today) return;
      const cents = categoryId === 'cat_equipment' ? Math.round(dollars) * 100 - 1 : Math.round(dollars) * 100;
      expenses.push({ id: U.uid('exp'), playerId: player.id, date, amount: cents, categoryId, description, notes: '', createdAt: created, updatedAt: created });
    };

    [cur - 2, cur - 1, cur].forEach((year, yi) => {
      const growth = [0.9, 1, 1.08][yi];
      const dateIn = (month) => U.toISO(month >= sm ? year : year + 1, month, 1 + Math.floor(rand() * 27));
      for (const [month, categoryId, description, a, j] of TEMPLATES) {
        if (a) add(avery, dateIn(month), between(a[0], a[1]) * growth, categoryId, description);
        if (j) add(jordan, dateIn(month), between(j[0], j[1]) * growth, categoryId, description);
      }
      for (const month of SHARPENING_MONTHS) {
        add(avery, dateIn(month), between(12, 25), 'cat_sharpening', 'Skate sharpening');
        add(jordan, dateIn(month), between(10, 18), 'cat_sharpening', 'Skate sharpening');
      }
      // Avery's club fees were a one-time payment before switching to monthly payment plans.
      if (yi === 0) add(avery, dateIn(8), 2150, 'cat_registration', 'Club fees (paid in full)');
    });

    const firstOfMonth = (offset) => U.addMonths(U.toISO(t.y, t.m, 1), offset, 1);
    const plans = [
      {
        id: 'plan_sample_club',
        playerId: avery.id,
        categoryId: 'cat_registration',
        description: 'Club fees - monthly plan',
        amount: 27500,
        frequency: 'monthly',
        startDate: firstOfMonth(-3),
        payments: 10,
        postedCount: 0,
        notes: 'Ten monthly payments for this season.',
        createdAt: created,
      },
      {
        id: 'plan_sample_lessons',
        playerId: jordan.id,
        categoryId: 'cat_training',
        description: 'Private skating lessons',
        amount: 12000,
        frequency: 'monthly',
        startDate: U.addMonths(U.toISO(t.y, t.m, 15), -5, 15),
        payments: null,
        postedCount: 0,
        notes: 'Ongoing until stopped.',
        createdAt: created,
      },
      {
        id: 'plan_sample_last_season',
        playerId: avery.id,
        categoryId: 'cat_registration',
        description: 'Club fees - last season plan',
        amount: 25000,
        frequency: 'monthly',
        startDate: firstOfMonth(-14),
        payments: 8,
        postedCount: 0,
        notes: '',
        createdAt: created,
      },
    ];

    // Trips are separate from player budgets. Hotel names and addresses are made up.
    const day = (offset) => U.addDays(today, offset);
    const trip = (id, name, start, nights, hotels, costs, notes = '') => ({
      id,
      name,
      startDate: day(start),
      endDate: day(start + nights),
      hotels: hotels.map(({ from = 0, to = nights, total, ...h }) => ({ ...h, checkIn: day(start + from), checkOut: day(start + to), total: total * 100 })),
      food: (costs.food || 0) * 100,
      gas: (costs.gas || 0) * 100,
      souvenirs: (costs.souvenirs || 0) * 100,
      misc: (costs.misc || 0) * 100,
      notes,
      createdAt: created,
      updatedAt: created,
    });
    const riverside = { name: 'Riverside Suites Hotel', address: '450 King Street, London, ON' };
    const trips = [
      trip('trip_sample_tri_city_1', 'Tri-City Classic', -395, 2, [{ ...riverside, rooms: 2, total: 636, rating: 4, notes: 'Pool and free breakfast. About 10 minutes to the rink.' }], {
        food: 240,
        gas: 85,
        souvenirs: 45,
        misc: 30,
      }),
      trip(
        'trip_sample_lakeshore',
        'Lakeshore Invitational',
        -300,
        2,
        [{ name: 'Maple Grove Inn', address: '88 Lakeshore Road, Barrie, ON', rooms: 1, total: 378, rating: 3, notes: 'Small rooms, but right next to the arena.' }],
        { food: 180, gas: 70, souvenirs: 25 }
      ),
      trip(
        'trip_sample_camp',
        'Summer camp road trip',
        -160,
        4,
        [
          { name: 'Highway 11 Motor Inn', address: '15 Station Road, North Bay, ON', rooms: 1, total: 119, rating: 2, to: 1, notes: 'Quick overnight stop on the way.' },
          { name: 'Pinecrest Lodge', address: '300 Lake Drive, Sudbury, ON', rooms: 1, total: 435, rating: 4, from: 1 },
        ],
        { food: 320, gas: 210, souvenirs: 40, misc: 60 },
        'Laundry and parking are in miscellaneous.'
      ),
      trip('trip_sample_tri_city_2', 'Tri-City Classic', -30, 2, [{ ...riverside, rooms: 2, total: 676, rating: 5, notes: 'Renovated rooms this year. Book early.' }], {
        food: 260,
        gas: 90,
        souvenirs: 60,
        misc: 35,
      }),
      trip('trip_sample_exhibition', 'Exhibition game', -12, 0, [], { food: 45, gas: 38 }),
      trip(
        'trip_sample_provincials',
        'Provincial championships',
        21,
        3,
        [{ name: 'Summit View Hotel', address: '2100 Hillside Avenue, Ottawa, ON', rooms: 2, total: 1074, rating: 0, notes: 'Booked through the team manager. Breakfast included.' }],
        { food: 400, gas: 120 }
      ),
    ];

    return {
      players: [avery, jordan],
      categories: HB.store.DEFAULT_CATEGORIES,
      expenses,
      plans,
      trips,
      charts: HB.store.DEFAULT_CHARTS,
      settings: { ...settings, lastBackupAt: null, backupSnoozeUntil: null },
      meta: { sample: true, createdAt: created },
    };
  }

  HB.sample = { build };
})();
