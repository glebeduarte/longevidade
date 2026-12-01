-- Etapa 2 da Obesidade: novos tipos de alerta
alter type public.tipo_alerta add value if not exists 'contato';
alter type public.tipo_alerta add value if not exists 'alimentar';
alter type public.tipo_alerta add value if not exists 'ausencia';
