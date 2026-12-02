-- READ ONLY. Run in STAGING after 0063. This does not trigger a job or update attendance.
select jobname,schedule,active from cron.job where jobname='ace-planned-shift-no-shows';
select d.start_time,d.end_time,d.status,d.return_message
from cron.job_run_details d join cron.job j on j.jobid=d.jobid
where j.jobname='ace-planned-shift-no-shows' order by d.start_time desc limit 5;
select p.full_name as employee,c.name as project,s.status,
 s.start_at at time zone 'Asia/Manila' as planned_start_ph,
 s.updated_at at time zone 'Asia/Manila' as updated_ph
from public.planned_shifts s join public.profiles p on p.id=s.employee_id join public.projects c on c.id=s.project_id
where s.status='NO_SHOW' order by s.updated_at desc limit 10;
