import {
  BookOpen, Library, Repeat, UserRound, Volume2, Bookmark, BookmarkCheck, X,
  ChevronLeft, ChevronRight, ChevronDown, Search, SlidersHorizontal, CircleHelp,
  CircleAlert, History, Check, Minus, Plus, Eye, EyeOff, Type, Monitor, Sun, Moon,
  Calendar, CalendarClock, Clock, Mail, Bell, Pause, WifiOff, CloudOff, Loader,
  MoreHorizontal, RotateCcw, Trash2, Download, LogOut, Copy, Signal, Tags, createElement,
} from "lucide";

const ICONS = {
  "book-open": BookOpen,
  library: Library,
  repeat: Repeat,
  "user-round": UserRound,
  "volume-2": Volume2,
  bookmark: Bookmark,
  "bookmark-check": BookmarkCheck,
  x: X,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  search: Search,
  "sliders-horizontal": SlidersHorizontal,
  "circle-help": CircleHelp,
  "circle-alert": CircleAlert,
  history: History,
  check: Check,
  minus: Minus,
  plus: Plus,
  eye: Eye,
  "eye-off": EyeOff,
  type: Type,
  monitor: Monitor,
  sun: Sun,
  moon: Moon,
  calendar: Calendar,
  "calendar-clock": CalendarClock,
  clock: Clock,
  mail: Mail,
  bell: Bell,
  pause: Pause,
  "wifi-off": WifiOff,
  "cloud-off": CloudOff,
  loader: Loader,
  "more-horizontal": MoreHorizontal,
  "rotate-ccw": RotateCcw,
  "trash-2": Trash2,
  download: Download,
  "log-out": LogOut,
  copy: Copy,
  signal: Signal,
  tags: Tags,
};

export function icon(name, size = 24) {
  const node = createElement(ICONS[name]);
  node.setAttribute("width", String(size));
  node.setAttribute("height", String(size));
  node.setAttribute("aria-hidden", "true");
  return node;
}
