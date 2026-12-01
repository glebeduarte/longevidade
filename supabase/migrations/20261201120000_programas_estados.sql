-- Vários programas: novos estados da matrícula e o encontro de reavaliação
alter type public.status_matricula add value if not exists 'rascunho';
alter type public.status_matricula add value if not exists 'aguardando';
alter type public.status_matricula add value if not exists 'pausada';
alter type public.tipo_encontro add value if not exists 'reavaliacao';
