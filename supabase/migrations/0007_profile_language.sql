-- =====================================================================
-- Notification language
--
-- The app sends its language (Accept-Language: ar | en) with every request,
-- and the backend saves it here, so notifications (in-app and push) are
-- written in the language the user chose in the app.
-- Existing users start in Arabic, the app's default language.
-- =====================================================================

alter table profiles
  add column if not exists language text not null default 'ar'
    check (language in ('ar', 'en'));
