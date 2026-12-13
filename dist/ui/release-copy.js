// Player-facing notes; the imported snapshot remains the source of game mechanics.
const notes = {
  'V0.24': [
    '28 видов питомцев: добавлено 16 новых существ.',
    'Три уникальные визуальные эволюции каждого питомца — всего 84 формы.',
    'Компактная вкладка питомцев: навыки, характеристики, сравнение и развитие.',
    'Обновлены изображения 16 противников.',
    'Исправлено закрытие раскрывающихся разделов при автообновлении.'
  ],
  'V0.23': [
    'Живые фоны мира: туман, свет, вода, огонь и магические эффекты.',
    'Пять настроек качества фоновых эффектов, включая автоматическую.'
  ],
  'V0.22.1': [
    'Хранитель мира [GM] Asterion наблюдает за чатом и периодически подсказывает игровые механики.',
    'Убрана кнопка прямого обращения к ГМу.'
  ],
  'V0.22': ['Мировой чат с виртуальными персонажами и контекстными диалогами.'],
  'V0.21.2': [
    'Исправлено самопроизвольное закрытие разделов сравнения крыльев и реликвий.',
    'Уведомления о полученных реликвиях и сундуках; указан источник реликвии.'
  ]
};
export function playerReleaseNotes(D) {
  // For future releases prefer the automatically imported versioned changelog,
  // not a raw commit title. The original source and history remain linked.
  if(Object.hasOwn(notes,D.version))return notes[D.version].slice();
  return [...new Set((D.news?.archive??[]).filter(a=>a.version===D.version).flatMap(a=>a.sections??[]).flatMap(s=>s.lines??[]).filter(l=>typeof l==='string'&&l.trim().length>0&&l.length<=180))].slice(0,5);
}
