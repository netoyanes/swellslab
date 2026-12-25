-- Agente 9 · Jefe de turno. Sus tablas (resumenes, alarmas, pausas) viven en la base común; aquí va su reloj.
-- pg_cron corre en UTC y Mazatlán está en UTC-7 todo el año: 9:30 de Mazatlán = 16:30 UTC.
select cron.schedule('agentes-jefe-resumen', '30 16 * * *', $$select privado.despertar_agente('jefe', '{"paso": "resumen"}'::jsonb)$$);
select cron.schedule('agentes-jefe-vigilar', '*/30 * * * *', $$select privado.despertar_agente('jefe', '{"paso": "vigilar"}'::jsonb)$$);
