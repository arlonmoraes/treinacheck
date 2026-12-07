-- DESFAZ a função de reabrir evento.
-- O botão "Reabrir" da tela do evento passa a dar erro até o código
-- também ser revertido. Datas e horários já alterados não voltam.

drop function if exists public.reabrir_evento(uuid, date, time, time);
