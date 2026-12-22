import Svg, { Path } from 'react-native-svg';

const PATHS = {
  today: 'M4 5h16M7 5v2.5M17 5v2.5M7 7.5l-3 3v8.5h6v-8.5zM17 7.5l-3 3V16h6v-5.5z',
  hanger: 'M12 9V7.8a2.3 2.3 0 1 0-2.3-2.3M12 9 3.5 15.6c-1.2.9-.6 2.9 1 2.9h15c1.6 0 2.2-2 1-2.9z',
  drawers: 'M5 3h14v17H5zM5 8.7h14M5 14.3h14M10.5 6h3M10.5 11.5h3M10.5 17h3M7 20v1.5M17 20v1.5',
  outfit: 'M8.5 3 4 5.5 5.5 10l2-.7V13h9V9.3l2 .7L20 5.5 15.5 3a3.5 3.5 0 0 1-7 0zM8 13v8h3l1-5 1 5h3v-8',
  person: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6',
  plus: 'M12 5v14M5 12h14',
  camera: 'M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
  photos: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.010',
  check: 'M5 12.5 10 17.5 19.5 7',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  pin: 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 13h8.4L17 7M10.5 10.5v6M13.5 10.5v6',
  sparkle: 'M11 4c.7 4.5 2.5 6.3 7 7-4.5.7-6.3 2.5-7 7-.7-4.5-2.5-6.3-7-7 4.5-.7 6.3-2.5 7-7zM18.5 16.5v4M16.5 18.5h4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3.5V8M16 3.5V8',
  suitcase: 'M4 8h16v11.5H4zM9 8V4.5h6V8M8.5 8v11.5M15.5 8v11.5',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  rain: 'M7 14.5a4 4 0 0 1 .4-8A5.5 5.5 0 0 1 18 8.2a3.2 3.2 0 0 1-.5 6.3zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3',
  chart: 'M5 20V11M12 20V4M19 20v-6',
  shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.7 0 2.8-1.1 3.7-2.5M13.3 9.5C14.2 8.1 15.3 7 17 7h3M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5',
  edit: 'M4 20l1-4.5L15.5 5 19 8.5 8.5 19zM13 7.5l3.5 3.5',
  washer: 'M5 3.5h14v17H5zM8 6.5h2M12 17.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8.5 14c2-1.2 4.5 1 7-.3',
} as const;

export type IconName = keyof typeof PATHS;

interface Props {
  name: IconName;
  size?: number;
  color: string;
  filled?: boolean;
}

export function Icon({ name, size = 24, color, filled = false }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'}>
      <Path d={PATHS[name]} stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
