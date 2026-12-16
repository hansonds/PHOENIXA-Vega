import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';
import { dp } from '../theme/scale';

/** Material icons (same set as the Android app), drawn white and tinted to any colour. */
const ICONS = {
  search: require('../../assets/icons/search.png'),
  favorite: require('../../assets/icons/favorite.png'),
  favorite_border: require('../../assets/icons/favorite_border.png'),
  settings: require('../../assets/icons/settings.png'),
  play: require('../../assets/icons/play.png'),
  info: require('../../assets/icons/info.png'),
  dns: require('../../assets/icons/dns.png'),
  person: require('../../assets/icons/person.png'),
  lock: require('../../assets/icons/lock.png'),
  login: require('../../assets/icons/login.png'),
  qr_code: require('../../assets/icons/qr_code.png'),
  star: require('../../assets/icons/star.png'),
  check_circle: require('../../assets/icons/check_circle.png'),
  check_circle_outline: require('../../assets/icons/check_circle_outline.png'),
  replay: require('../../assets/icons/replay.png'),
  tv: require('../../assets/icons/tv.png'),
  logout: require('../../assets/icons/logout.png'),
  check: require('../../assets/icons/check.png'),
  closed_caption: require('../../assets/icons/closed_caption.png'),
  surround_sound: require('../../assets/icons/surround_sound.png'),
  speed: require('../../assets/icons/speed.png'),
  aspect_ratio: require('../../assets/icons/aspect_ratio.png'),
  skip_next: require('../../assets/icons/skip_next.png'),
  replay_10: require('../../assets/icons/replay_10.png'),
  forward_10: require('../../assets/icons/forward_10.png'),
  pause: require('../../assets/icons/pause.png'),
  menu_book: require('../../assets/icons/menu_book.png'),
  add: require('../../assets/icons/add.png'),
  delete: require('../../assets/icons/delete.png'),
  link: require('../../assets/icons/link.png'),
  open_in_new: require('../../assets/icons/open_in_new.png'),
  movie: require('../../assets/icons/movie.png'),
  close: require('../../assets/icons/close.png'),
  history: require('../../assets/icons/history.png'),
  home: require('../../assets/icons/home.png'),
  video_library: require('../../assets/icons/video_library.png'),
  add_circle_outline: require('../../assets/icons/add_circle_outline.png'),
  groups: require('../../assets/icons/groups.png'),
  campaign: require('../../assets/icons/campaign.png'),
  theaters: require('../../assets/icons/theaters.png'),
  collections_bookmark: require('../../assets/icons/collections_bookmark.png'),
  person_add: require('../../assets/icons/person_add.png'),
  sync: require('../../assets/icons/sync.png'),
  mic: require('../../assets/icons/mic.png'),
  refresh: require('../../assets/icons/refresh.png'),
  restart_alt: require('../../assets/icons/restart_alt.png'),
  power_settings_new: require('../../assets/icons/power_settings_new.png'),
  edit: require('../../assets/icons/edit.png'),
  devices: require('../../assets/icons/devices.png'),
  phone_android: require('../../assets/icons/phone_android.png'),
  computer: require('../../assets/icons/computer.png'),
  system_update: require('../../assets/icons/system_update.png'),
  send: require('../../assets/icons/send.png'),
  play_arrow: require('../../assets/icons/play_arrow.png'),
  delete_outline: require('../../assets/icons/delete_outline.png'),
  dashboard: require('../../assets/icons/dashboard.png'),
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, size, color, style }: { name: IconName; size: number; color: string; style?: StyleProp<ImageStyle> }) {
  return <Image source={ICONS[name]} style={[{ width: dp(size), height: dp(size), tintColor: color }, style]} resizeMode="contain" />;
}
