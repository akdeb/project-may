-- Telegram: a family member links their Telegram chat by sending "/start <access_token>" to the bot.
-- After that, every text they send the bot becomes a note (public.notes) that Sprout reads to Gran.
-- Written only by the telegram-webhook Edge Function (service role). family_members stays revoked from anon.

alter table public.family_members add column telegram_chat_id bigint; -- Telegram private chat id; null = not linked

-- One chat links to one family member. Re-linking with another code moves the chat (the function clears the old row first).
create unique index family_members_telegram_chat on public.family_members (telegram_chat_id)
    where telegram_chat_id is not null;

comment on column public.family_members.telegram_chat_id is
    'Telegram private chat id, set by "/start <access_token>" in the bot. Texts from this chat become notes.';
