import type { RoomThemeId } from '@wanasatna/shared';

export const ROOM_THEME_CATALOG: ReadonlyArray<{
  id: RoomThemeId;
  name: string;
  colors: readonly [string, string];
}> = [
  { id: 'default', name: 'مظهر وناستنا الأصلي', colors: ['#0d0d1a', '#00d4ff'] },
  { id: 'night-majlis', name: 'جلسة ليلية', colors: ['#172441', '#d8aa70'] },
  { id: 'arcade', name: 'أركيد', colors: ['#272130', '#e16c75'] },
  { id: 'space', name: 'فضاء', colors: ['#102557', '#71b5ef'] },
  { id: 'infinity', name: 'اللانهائية', colors: ['#ecf4fd', '#3379c1'] },
  { id: 'still-water', name: 'سكون الماء', colors: ['#dbe9eb', '#227c8b'] },
  { id: 'pink-world', name: 'عالم وردي لطيف', colors: ['#fff2f2', '#b74875'] },
  { id: 'cat-cafe', name: 'مقهى القطط', colors: ['#f7e8d9', '#88543d'] },
  { id: 'enchanted-forest', name: 'غابة سحرية', colors: ['#dce9d7', '#427454'] },
  { id: 'dream-cloud', name: 'سحابة الأحلام', colors: ['#e6eafb', '#705cbd'] },
  { id: 'friendly-ghost-palace', name: 'قصر الأشباح اللطيفة', colors: ['#e7dff0', '#70518d'] },
];
