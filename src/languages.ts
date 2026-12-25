export interface Language {
  code: string;
  name: string;
  flag: string;
  speech: string | null; // null: no speech recognition
  tts: string | null; // null: no spoken output
  experimental?: boolean;
}

// Amazigh varieties stay separate and experimental until native speakers have checked them.
export const LANGUAGES: Language[] = [
  { code: 'ar-MA', name: 'الدارجة المغربية', flag: '🇲🇦', speech: 'ar-MA', tts: 'ar' },
  { code: 'shi', name: 'تشلحيت', flag: 'ⵣ', speech: null, tts: null, experimental: true },
  { code: 'tzm', name: 'تمازيغت الأطلس المتوسط', flag: 'ⵣ', speech: null, tts: null, experimental: true },
  { code: 'rif', name: 'تاريفيت', flag: 'ⵣ', speech: null, tts: null, experimental: true },
  { code: 'ar', name: 'العربية الفصحى', flag: '🇸🇦', speech: 'ar-SA', tts: 'ar' },
  { code: 'tr', name: 'التركية', flag: '🇹🇷', speech: 'tr-TR', tts: 'tr' },
  { code: 'fr', name: 'الفرنسية', flag: '🇫🇷', speech: 'fr-FR', tts: 'fr' },
  { code: 'en', name: 'الإنجليزية', flag: '🇬🇧', speech: 'en-US', tts: 'en' },
  { code: 'es', name: 'الإسبانية', flag: '🇪🇸', speech: 'es-ES', tts: 'es' },
  { code: 'de', name: 'الألمانية', flag: '🇩🇪', speech: 'de-DE', tts: 'de' },
  { code: 'it', name: 'الإيطالية', flag: '🇮🇹', speech: 'it-IT', tts: 'it' },
  { code: 'pt', name: 'البرتغالية', flag: '🇵🇹', speech: 'pt-PT', tts: 'pt' },
  { code: 'ru', name: 'الروسية', flag: '🇷🇺', speech: 'ru-RU', tts: 'ru' },
  { code: 'zh-CN', name: 'الصينية المبسطة', flag: '🇨🇳', speech: 'zh-CN', tts: 'zh-CN' },
  { code: 'ja', name: 'اليابانية', flag: '🇯🇵', speech: 'ja-JP', tts: 'ja' },
  { code: 'ko', name: 'الكورية', flag: '🇰🇷', speech: 'ko-KR', tts: 'ko' },
  { code: 'nl', name: 'الهولندية', flag: '🇳🇱', speech: 'nl-NL', tts: 'nl' },
  { code: 'sv', name: 'السويدية', flag: '🇸🇪', speech: 'sv-SE', tts: 'sv' },
  { code: 'nb', name: 'النرويجية', flag: '🇳🇴', speech: 'nb-NO', tts: 'no' },
  { code: 'da', name: 'الدنماركية', flag: '🇩🇰', speech: 'da-DK', tts: 'da' },
  { code: 'fi', name: 'الفنلندية', flag: '🇫🇮', speech: 'fi-FI', tts: 'fi' },
  { code: 'pl', name: 'البولندية', flag: '🇵🇱', speech: 'pl-PL', tts: 'pl' },
  { code: 'el', name: 'اليونانية', flag: '🇬🇷', speech: 'el-GR', tts: 'el' },
  { code: 'ro', name: 'الرومانية', flag: '🇷🇴', speech: 'ro-RO', tts: 'ro' },
  { code: 'hu', name: 'المجرية', flag: '🇭🇺', speech: 'hu-HU', tts: 'hu' },
  { code: 'cs', name: 'التشيكية', flag: '🇨🇿', speech: 'cs-CZ', tts: 'cs' },
  { code: 'uk', name: 'الأوكرانية', flag: '🇺🇦', speech: 'uk-UA', tts: 'uk' },
  { code: 'hi', name: 'الهندية', flag: '🇮🇳', speech: 'hi-IN', tts: 'hi' },
  { code: 'ur', name: 'الأردية', flag: '🇵🇰', speech: 'ur-PK', tts: 'ur' },
  { code: 'id', name: 'الإندونيسية', flag: '🇮🇩', speech: 'id-ID', tts: 'id' },
  { code: 'ms', name: 'الملايوية', flag: '🇲🇾', speech: 'ms-MY', tts: 'ms' },
  { code: 'th', name: 'التايلاندية', flag: '🇹🇭', speech: 'th-TH', tts: 'th' },
  { code: 'vi', name: 'الفيتنامية', flag: '🇻🇳', speech: 'vi-VN', tts: 'vi' },
  { code: 'ar-EG', name: 'المصرية', flag: '🇪🇬', speech: 'ar-EG', tts: 'ar' },
  { code: 'ar-AE', name: 'الخليجية', flag: '🇦🇪', speech: 'ar-AE', tts: 'ar' },
  { code: 'ar-LB', name: 'اللبنانية', flag: '🇱🇧', speech: 'ar-LB', tts: 'ar' },
  { code: 'ar-JO', name: 'الأردنية', flag: '🇯🇴', speech: 'ar-JO', tts: 'ar' },
  { code: 'he', name: 'العبرية', flag: '🇮🇱', speech: 'he-IL', tts: 'iw' },
  { code: 'fa', name: 'الفارسية', flag: '🇮🇷', speech: 'fa-IR', tts: 'fa' },
  { code: 'sw', name: 'السواحيلية', flag: '🇹🇿', speech: 'sw-KE', tts: 'sw' },
  { code: 'am', name: 'الأمهرية', flag: '🇪🇹', speech: 'am-ET', tts: 'am' },
];

export const getLang = (code: string) => LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
