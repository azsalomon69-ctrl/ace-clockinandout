(() => {
    window.ACEPrepareClientShell?.();
    const pageRoutes={today:'/client-dashboard',history:'/client-history',employees:'/client-employees'};
    const legacyParams=new URLSearchParams(window.location.search||''),legacyView=legacyParams.get('view');
    if(/\/client-dashboard(?:\.html)?\/?$/.test(window.location.pathname||'')&&['history','employees'].includes(legacyView)){
        legacyParams.delete('view');window.location.replace(pageRoutes[legacyView]+(legacyParams.size?'?'+legacyParams:'')+(window.location.hash||''));return;
    }
    if(/\/client-(?:dashboard|history|employees)\.html$/.test(window.location.pathname||''))window.history.replaceState(null,'',window.location.pathname.replace(/\.html$/,'')+(window.location.search||'')+(window.location.hash||''));
    const fixedPage=document.body?.dataset?.clientView;
    const navigateClientPage=view=>{window.location.assign(pageRoutes[view]);};
    const $ = id => document.getElementById(id);
    const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const hours = seconds => Math.floor(Math.max(0, seconds) / 3600) + 'h ' + Math.floor(Math.max(0, seconds) % 3600 / 60) + 'm';
    const zones=window.ACETimeZones;
    zones.populate($('clientDisplayTimeZone'));
    let displayTimeZone='Asia/Manila';
    const zoneLabel=()=>zones.label(displayTimeZone)+' · '+displayTimeZone;
    const freshnessLabel=elapsed=>{const minutes=Math.max(0,Math.floor(elapsed/60000));return 'Refreshed '+(minutes<1?'just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+'h'+(minutes%60?' '+minutes%60+'m':'')+' ago')+' · Manual refresh';};
    let lastRefreshed=null,lastAttendanceData=null,employeeProfileData=null;
    const freshnessClock=()=>globalThis.performance?.now?.()??Date.now();
    function updateFreshness(){if(!lastRefreshed)return;$('clientMessage').textContent=freshnessLabel(freshnessClock()-lastRefreshed.at);$('clientMessage').title=lastRefreshed.asOf?'Data as of '+time(lastRefreshed.asOf)+' · '+zoneLabel():'Use Refresh to load the latest data.';}
    function markRefreshed(data){lastRefreshed={at:freshnessClock(),asOf:Number.isFinite(Date.parse(data.as_of))?data.as_of:null};updateFreshness();}
    function updateDisplayLabels(){
        document.querySelectorAll('[data-client-timezone-label]').forEach(node=>node.textContent='Times shown in '+zoneLabel());
        $('clientDateScope').hidden=directoryMode;
        $('clientDateScope').textContent=directoryMode?'Employee lists use your current project access.':'Date filters and Today use '+zoneLabel()+'.';
        if(employeeProfileArgs)$('clientEmployeeScope').textContent=employeeProfileArgs.from+' to '+employeeProfileArgs.to+' · Local date range · '+zoneLabel();
    }
    const time = value => value ? new Date(value).toLocaleString('en-GB',{timeZone:displayTimeZone,dateStyle:'medium',timeStyle:'short',hour12:true}).replace(/\b(am|pm)\b/g,value=>value.toUpperCase()) : 'In progress';
    const employeeAvatar = row => {
        const initials = escape((row.employee_name || 'Employee').trim().split(/\s+/).map(part => Array.from(part)[0]).slice(0, 2).join(''));
        let url; try { url = new URL(row.employee_picture_url); } catch { return initials; }
        return url.protocol === 'https:' ? '<img src="' + escape(url.href) + '" alt="" referrerpolicy="no-referrer">' : initials;
    };
    const displayTime = value => {
        if (!value) return '<span class="client-live"><i aria-hidden="true"></i>In progress</span>';
        const date = new Date(value);
        return '<span class="client-cell-date">' + escape(date.toLocaleDateString('en-GB', { timeZone: displayTimeZone, day: '2-digit', month: 'short', year: 'numeric' })) + '</span><span class="client-cell-time">' + escape(date.toLocaleTimeString('en-GB', { timeZone: displayTimeZone, hour: '2-digit', minute: '2-digit',hour12:true }).replace(/\b(am|pm)\b/g,value=>value.toUpperCase())) + '</span>';
    };
    const day = () => zones.parts(Date.now(),displayTimeZone).date;
    const attendanceBadge = (r,history=mode!=='ACTIVE') => {
        const status=window.ACEClientReportStatus;
        const code=history?status.historyCode(r):r.attendance_status;
        return '<span class="client-attendance-status client-attendance-'+escape((code||'').toLowerCase())+'">'+escape(status.label(r,history))+'</span>'+(r.attendance_status==='LATE'?'<span class="client-cell-time">'+Math.max(0,Number(r.arrival_difference_minutes)||0)+' min late</span>':!history&&r.clock_in_at?'<span class="client-cell-time">'+(r.clock_out_at?'Completed':'On shift')+'</span>':'');
    };
    const plannedTime = r => r.planned_start_at ? '<span class="client-cell-date">'+escape(time(r.planned_start_at))+'</span><span class="client-cell-time">to '+escape(time(r.planned_end_at))+'</span>' : '<span class="client-muted">No planned shift</span>';
    const difference = r => r.difference_minutes == null ? '—' : (r.difference_minutes>0?'+':'')+r.difference_minutes+' min';
    const hoursComparison = (row, summary=false) => {
        const planned = summary ? Number(row.planned_seconds)||0 : row.planned_start_at && row.planned_end_at ? Math.max(0,(Date.parse(row.planned_end_at)-Date.parse(row.planned_start_at))/1000) : null;
        const worked = Math.max(0,Number(row.worked_seconds)||0);
        const final = summary || !!row.clock_out_at;
        const minutes = summary && planned>0 ? Math.floor((worked-planned)/60) : row.difference_minutes;
        const signedHours = value => (value<0?'−':value>0?'+':'')+hours(Math.abs(value)*60);
        const caption = planned==null || planned===0 ? 'No planned hours' : !final ? (row.clock_in_at?'In progress · difference after clock-out':'Not clocked in') : minutes==null ? 'Difference unavailable' : minutes===0 ? 'Matches planned hours' : signedHours(minutes)+' vs planned';
        return '<div class="client-hours-comparison"><div class="client-hours-values"><span><small>Planned</small><strong>'+(planned==null?'—':hours(planned))+'</strong></span><span><small>Worked</small><strong>'+hours(worked)+'</strong></span></div><span class="client-hours-delta" title="Worked hours minus planned hours'+(summary?'; includes unscheduled work and shifts still in progress':'')+'">'+escape(caption)+(summary&&Number(row.active)>0?' so far · '+Number(row.active)+' ongoing':'')+'</span></div>';
    };
    const tableLabels = summary => summary ? ['Employee','Projects','Shifts','Working now','Hours comparison','Late','Absences'] : ['Employee','Project','Planned','Clock in','Clock out','Hours comparison','Status','Activities'];
    const actualTime=(r,end=false)=>!r.clock_in_at?'<span class="client-muted">—</span>':displayTime(end?r.clock_out_at:r.clock_in_at);
    let accountRole='Client',directoryMode=false,directoryPage=1,directoryTotal=0,directoryRows=[];
    let selectedProjects = [], projectsList = [], skeletonRowCount = 3, accessRevision = 0, checkingAccess = false;
    const accessKey = projects => JSON.stringify(projects.map(p => [p.id,p.access_level || "VIEW"]).sort((a,b)=>a[0].localeCompare(b[0])));
    let mode = 'ACTIVE', page = 1, total = 0, rows = [], generation = 0, busy = false, hasAccess = false, exportBusy=false;

    const employeePicker=window.ACEClientEmployeePicker?.mount({projects:()=>selectedProjects,changed:()=>updateFilterNotice(),request:(url,options)=>window.ACEAuth.request(url,options)});
    const filters = () => ({ timeZone:displayTimeZone, from: $('clientFrom').value, to: $('clientTo').value, status: mode, projectIds: selectedProjects.length ? selectedProjects : undefined, employeeId:mode==='ACTIVE'?$('clientEmployee').value||undefined:undefined,employeeIds:mode!=='ACTIVE'&&employeePicker?.values().length?employeePicker.values():undefined, view: $('clientView').value || 'shifts', sort:$('clientSort').value||'latest', reporting:'PLANNED', attendanceStatus:$('clientAttendanceStatus').value||undefined, page });
    let preferenceOwner=null,preferences=null;
    const preferencePage=()=>fixedPage||(directoryMode?'employees':mode==='ACTIVE'?'today':'history');
    function persistPreferences(){if(preferenceOwner&&preferences&&window.ACEClientPreferences)preferences=window.ACEClientPreferences.write(preferenceOwner,preferences);}
    function saveAppliedPreferences(values){
        if(!preferences)return;
        preferences.lastPage=preferencePage();preferences.pages[preferencePage()]={projectIds:values.projectIds||[],employeeId:values.employeeId||null,employeeIds:values.employeeIds||[],attendanceStatus:values.attendanceStatus||'',view:values.view,sort:values.sort,period:$('clientPeriod').value,from:values.from,to:values.to,search:directoryMode?$('clientDirectorySearch').value.trim():''};persistPreferences();
    }
    function pruneRememberedProjects(projects){
        if(!preferences)return;const allowed=new Set(projects.map(project=>project.id));
        for(const value of Object.values(preferences.pages))value.projectIds=value.projectIds.filter(id=>allowed.has(id));persistPreferences();
    }
    function restorePreferences(profile){
        if(!window.ACEClientPreferences||!profile.id)return true;
        preferenceOwner=profile.id;preferences=window.ACEClientPreferences.read(preferenceOwner);
        const params=new URLSearchParams(window.location.search||'');
        if(params.get('resume')==='1'){
            if(preferences.lastPage!==preferencePage()&&!params.has('account')){window.location.replace(pageRoutes[preferences.lastPage]);return false;}
            params.delete('resume');window.history.replaceState(null,'',window.location.pathname+(params.size?'?'+params:'')+(window.location.hash||''));
        }
        displayTimeZone=zones.read(profile.id,preferences.displayTimeZone);preferences.displayTimeZone=displayTimeZone;zones.save(profile.id,displayTimeZone);
        const saved=preferences.pages[preferencePage()];
        if(saved){
            employeePicker?.set(saved.employeeIds||[]);
            selectedProjects=[...saved.projectIds];$('clientView').value=saved.view;$('clientSort').value=saved.sort;$('clientAttendanceStatus').value=saved.attendanceStatus;$('clientPeriod').value=saved.period;$('clientDirectorySearch').value=saved.search;
            if(saved.employeeId){$('clientEmployee').innerHTML+='<option value="'+escape(saved.employeeId)+'">Selected employee</option>';$('clientEmployee').value=saved.employeeId;}
            if(saved.period==='custom'){$('clientFrom').value=saved.from;$('clientTo').value=saved.to;}else applyDatePreset();
        }
        if(!saved)applyDatePreset();
        displayTimeZone=zones.normalize(preferences.displayTimeZone);$('clientDisplayTimeZone').value=displayTimeZone;$('clientDisplayTimeZone')._aceSelectRefresh?.();updateDisplayLabels();
        exportTimeZone=preferences.exportTimeZone;
        document.querySelectorAll('.client-export-timezone select').forEach(select=>{select.value=exportTimeZone;select._aceSelectRefresh?.();});
        updateSortChoices();for(const id of ['clientEmployee','clientView','clientSort','clientAttendanceStatus','clientPeriod'])$(id)._aceSelectRefresh?.();
        updateCustomDates();updateQuickFilterState();window.ACEClientDates?.refresh();
        preferences.lastPage=preferencePage();persistPreferences();return true;
    }
    let appliedFilters=null,appliedSelection=null;
    const selectionKey=()=>JSON.stringify(directoryMode?{projects:[...selectedProjects].sort(),search:$('clientDirectorySearch').value.trim()}:{...filters(),page:undefined,projectIds:[...selectedProjects].sort()});
    const rememberApplied=(key,values=filters())=>{appliedFilters={...values,employeeIds:values.employeeIds?[...values.employeeIds]:undefined,projectIds:values.projectIds?[...values.projectIds]:undefined};appliedSelection=key;saveAppliedPreferences(appliedFilters);};
    function updateFilterNotice(){
        const dirty=appliedSelection!==null&&selectionKey()!==appliedSelection;
        $('clientFilterNotice').hidden=!dirty;$('clientApplyFilters').textContent=dirty?'Apply changes':'Apply';
        $('clientPrevious').disabled=busy||dirty||page<=1;$('clientNext').disabled=busy||dirty||page*25>=total;
        $('clientDirectoryPrevious').disabled=busy||dirty||directoryPage<=1;$('clientDirectoryNext').disabled=busy||dirty||directoryPage*25>=directoryTotal;
        $('clientPrevious').title=$('clientNext').title=dirty?'Apply or reset your filter changes first.':'';
        $('clientResetFilters').disabled=busy;
        exportEnabled(!dirty&&!busy&&total>0&&hasAccess);
    }
    function updateSortChoices(){
        const summary=$('clientView').value==='employees';
        for(const option of $('clientSort').options||[])option.disabled=summary&&['latest','oldest','attendance'].includes(option.value);
        if(summary&&['latest','oldest','attendance'].includes($('clientSort').value))$('clientSort').value='name_asc';
        $('clientSort')._aceSelectRefresh?.();
    }
    const exportEnabled = enabled => { $('clientPdf').disabled = $('clientCsv').disabled = $('clientExcel').disabled = !enabled||exportBusy; };
    const clear = () => {
        lastRefreshed=null;lastAttendanceData=null;
        rows = []; total = 0; directoryRows=[];$('clientDirectoryRows').replaceChildren();$('clientDirectoryMessage').textContent='';$('clientPlanShifts').hidden=true;$('clientQuickFilterStatus').hidden=true;
        $('clientRows').replaceChildren();
        ['clientEmployees', 'clientShifts', 'clientActive', 'clientWorked', 'clientNoShows'].forEach(id => $(id).textContent = '—');
        $('clientActivityDialog').hidePopover();
        closeEmployeeProfile();
        exportEnabled(false);
    };
    function showState(kind, description) {
        if (kind === 'loading') { $('clientState').hidden = true; $('clientWorkspace').hidden = false; setResultsLoading(true); return; }
        setResultsLoading(false); $('clientRows').replaceChildren();
        $('clientWorkspace').hidden = true;
        $('clientState').hidden = false;
        $('clientState').setAttribute('aria-busy', String(kind === 'loading'));
        $('clientStateSkeleton').hidden = kind !== 'loading';
        $('clientStateHelp').hidden = kind !== 'no-access';
        $('clientStateAction').hidden = kind === 'loading';
        $('clientStateTitle').textContent = kind === 'loading' ? 'Loading attendance' : kind === 'no-access' ? 'No employees to display' : 'Attendance unavailable';
        $('clientStateDescription').textContent = description || (kind === 'loading' ? 'Checking your attendance access.' : 'Your administrator hasn’t granted access to employee attendance yet. Once access is added, their hours and activities will appear here.');
        $('clientStateAction').textContent = kind === 'no-access' ? 'Check again' : 'Try again';
        $('clientStateIcon').src = kind === 'error' ? 'assets/icons/circle-alert.svg' : 'assets/icons/users.svg';
    }
    let loadingView='';
    function setResultsLoading(loading) {
        $('clientWorkspace').classList.toggle('client-is-loading', loading);
        $('clientWorkspace').inert = loading;
        $('clientWorkspace').setAttribute('aria-busy', String(loading));
        $('clientResults').setAttribute('aria-busy', String(loading));
        $('clientResultLoading').hidden = true;
        if (loading) {
            document.querySelectorAll('.client-export-menu:popover-open').forEach(menu=>menu.hidePopover());
            window.ACEClientDates?.close();
            const labels = tableLabels($('clientView').value === 'employees');
            const keepRows=rows.length>0 && loadingView===String($('clientView').value);
            if(!keepRows){
            $('clientTableHead').innerHTML = '<tr>' + labels.map(label => '<th>' + label + '</th>').join('') + '</tr>';
            $('clientRows').innerHTML = Array.from({length:skeletonRowCount}, () => '<tr class="client-skeleton-table-row" aria-hidden="true">' + labels.map((label,i) => '<td data-label="' + label + '"><span class="client-skeleton-cell' + (i===0 ? ' client-skeleton-person' : '') + '"></span></td>').join('') + '</tr>').join('');
            }
            loadingView=String($('clientView').value);
            $('clientTableScroll').hidden = false; $('clientResultEmpty').hidden = true; $('clientPagination').hidden = false;
            $('clientPrevious').disabled = $('clientNext').disabled = true;
            exportEnabled(false);
        }
    }
    const employeeName = row => '<button type="button" class="client-employee-link" data-employee="' + escape(row.user_id) + '">' + escape(row.employee_name || 'Employee') + '</button>';
    function renderResults(data) {
        lastAttendanceData=data;
        rows = data.items; total = data.total; skeletonRowCount = Math.min(10, Math.max(1, rows.length || 3));
        const counts=data.attendance_counts||{};
        $('clientEmployees').textContent = mode==='ACTIVE'?(counts.ON_SHIFT??data.active):data.employees;
        $('clientShifts').textContent = mode==='ACTIVE'?(counts.NOT_ARRIVED??data.not_arrived??0):(data.shifts??total);
        $('clientActive').textContent = mode==='ACTIVE'?(counts.FINISHED_TODAY??data.finished_today??0):data.active;
        $('clientWorked').textContent = mode==='ACTIVE'?(counts.LATE??data.late??0):hours(data.worked_seconds);
        $('clientNoShows').textContent=counts.NO_SHOW??data.absences??0;
        updateQuickFilterState();
        const summary = $('clientView').value === 'employees';
        $('clientTableTitle').textContent=summary?'Employee totals':'Shift list';
        $('clientTableHead').innerHTML = '<tr>' + tableLabels(summary).map(label => '<th>' + label + '</th>').join('') + '</tr>';
        $('clientRows').innerHTML = summary ? rows.map(r => '<tr><td data-label="Employee"><div class="client-person"><span class="client-person-avatar" aria-hidden="true">' + employeeAvatar(r) + '</span>' + employeeName(r) + '</div></td><td data-label="Projects"><span class="client-project-tag">' + escape((r.project_names || []).join(', ')) + '</span></td><td data-label="Shifts">' + Number(r.shifts) + '</td><td data-label="Working now">' + Number(r.active) + '</td><td data-label="Hours comparison">'+hoursComparison(r,true)+'</td><td data-label="Late">'+Number(r.late||0)+'</td><td data-label="Absences">'+Number(r.absences||0)+'</td></tr>').join('') : rows.map((r, i) => '<tr><td data-label="Employee"><div class="client-person"><span class="client-person-avatar" aria-hidden="true">' + employeeAvatar(r) + '</span>' + employeeName(r) + '</div></td><td data-label="Project"><span class="client-project-tag">' + escape(r.project_name) + '</span></td><td data-label="Planned">'+plannedTime(r)+'</td><td data-label="Clock in">' + actualTime(r) + '</td><td data-label="Clock out">' + actualTime(r,true) + '</td><td data-label="Hours comparison">'+hoursComparison(r)+'</td><td data-label="Status">'+attendanceBadge(r)+'</td><td data-label="Activities">' + (r.activities.length ? '<button class="entry-activity-trigger" type="button" aria-haspopup="dialog" aria-controls="clientActivityDialog" aria-expanded="false" data-activities="' + i + '">' + r.activities.length + ' activit' + (r.activities.length === 1 ? 'y' : 'ies') + '</button>' : '—') + '</td></tr>').join('');
        $('clientTableScroll').hidden = !rows.length;
        $('clientPagination').hidden = !rows.length;
        $('clientResultEmpty').hidden = Boolean(rows.length);
        if (!rows.length) {
            $('clientEmptyTitle').textContent = mode === 'ACTIVE' ? 'No shifts to display' : 'No time entries';
            $('clientEmptyDescription').textContent = mode === 'ACTIVE' ? 'Today’s scheduled shifts and employees working now will appear here. Try another filter or check again later.' : 'There are no entries for the selected project and dates. Try another project or date range.';
            $('clientEmptyAction').textContent = mode === 'ACTIVE' ? 'View history' : 'Reset filters';
            if(mode==='ACTIVE'&&quickLabels[$('clientAttendanceStatus').value]){$('clientEmptyTitle').textContent='No matching shifts';$('clientEmptyDescription').textContent='No shifts match '+quickLabels[$('clientAttendanceStatus').value].toLowerCase()+' for your selected projects and employee.';$('clientEmptyAction').textContent='Show all statuses';}
        }
        $('clientPage').textContent = total?((page-1)*25+1)+'–'+Math.min((page-1)*25+rows.length,total)+' of '+total+' '+(summary?'employees':'shifts'):'0 results';
        $('clientPrevious').disabled = page <= 1;
        $('clientNext').disabled = page * 25 >= total;
        exportEnabled(total > 0);
    }
    async function refresh() {
        employeePicker?.close();
        if (!directoryMode && mode !== 'ACTIVE' && (!$('clientFrom').value || !$('clientTo').value || $('clientTo').value < $('clientFrom').value || (Date.parse($('clientTo').value) - Date.parse($('clientFrom').value)) / 86400000 > 366)) {
            lastRefreshed=null;$('clientMessage').textContent = 'Choose a valid date range of up to 12 months.';
            return;
        }
        const current = ++generation;
        busy = true; $('clientRefresh').disabled = true;
        $('clientMessage').textContent = '';
        clear();
        if (hasAccess && !$('clientWorkspace').hidden) setResultsLoading(true);
        else showState('loading');
        try {
            const projects = await window.ACEAuth.request('/v1/client/projects');
            if (current !== generation) return;
            projectsList = projects;updateAccessLabels(projects);pruneRememberedProjects(projects);
            selectedProjects = selectedProjects.filter(id => projects.some(p => p.id === id));
            renderProjectChoices();
            hasAccess = projects.length > 0;
            if (!hasAccess) { showState('no-access'); $('clientMessage').textContent = ''; return; }
            if(directoryMode){await loadDirectory(current);return;}
            const requestFilters=filters(),requestSelection=selectionKey();
            const data = await window.ACEAuth.request('/v1/client/attendance/search', { method: 'POST', body: JSON.stringify(requestFilters) });
            if (current !== generation) return;
            if (!data.items.length && data.total > 0 && page > 1) { page = 1; return refresh(); }
            $('clientState').hidden = true;
            $('clientWorkspace').hidden = false;
            setResultsLoading(false);
            const employee = $('clientEmployee').value,employeeLabel=$('clientEmployee').selectedOptions?.[0]?.textContent||'Selected employee';
            $('clientEmployee').innerHTML = '<option value="">All employees</option>' + (data.employee_options || []).map(e => '<option value="' + escape(e.id) + '">' + escape(e.name || 'Employee') + '</option>').join('');
            if(employee&&!(data.employee_options||[]).some(option=>option.id===employee))$('clientEmployee').innerHTML+='<option value="'+escape(employee)+'">'+escape(employeeLabel)+'</option>';
            $('clientEmployee').value = employee;employeePicker?.names(data.employee_options||[]);
            rememberApplied(requestSelection,requestFilters);renderResults(data);setDirectoryLayout();updateFilterNotice();
            markRefreshed(data);
        } catch (error) {
            if (current !== generation) return;
            clear();
            showState('error', error.status === 403 ? 'Your attendance access may have changed. Contact your administrator or try again.' : directoryMode?'We couldn’t load employees. Refresh to try again.':'We couldn’t load your attendance. Check your connection and try again.');
            $('clientMessage').textContent = '';
        } finally {
            if (current === generation) { busy = false; $('clientRefresh').disabled = false;updateFilterNotice(); }
        }
    }
    let exportTimeZone='Asia/Manila';
    document.querySelectorAll('.client-export-actions').forEach(container=>{
        const label=document.createElement('label');label.className='client-export-timezone';label.innerHTML='<span>Export time zone</span><select class="form-select" aria-label="Export time zone"><option value="Asia/Manila">PH time</option><option value="Asia/Jerusalem">Israel time</option></select>';
        container.prepend(label);
        const menu=document.createElement('div');menu.className='client-export-menu';menu.popover='auto';menu.setAttribute('aria-label','Export attendance');menu.setAttribute('role','group');
        const title=document.createElement('strong');title.className='client-export-menu-title';title.textContent='Export report';menu.append(title);
        [...container.children].forEach(child=>{if(child.matches('.btn')){const icon=document.createElement('img');icon.src='assets/icons/'+(child.id.endsWith('Pdf')?'printer':'file-text')+'.svg';icon.width=15;icon.height=15;icon.alt='';child.prepend(icon);}menu.append(child);});
        const toggle=document.createElement('button');toggle.type='button';toggle.className='btn btn-outline client-export-toggle';toggle.innerHTML='<img src="assets/icons/download.svg" width="15" height="15" alt="">Export<img src="assets/icons/chevron-down.svg" width="13" height="13" alt="">';toggle.setAttribute('aria-expanded','false');
        toggle.popoverTargetElement=menu;
        menu.addEventListener('beforetoggle',event=>{if(event.newState!=='open')return;requestAnimationFrame(()=>{const anchor=toggle.getBoundingClientRect(),width=Math.min(270,innerWidth-24);menu.style.width=width+'px';menu.style.left=Math.max(12,Math.min(anchor.right-width,innerWidth-width-12))+'px';menu.style.top=Math.max(12,Math.min(anchor.bottom+8,innerHeight-menu.offsetHeight-12))+'px';});});
        menu.addEventListener('toggle',()=>toggle.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));container.append(toggle,menu);
        zones.populate(label.querySelector('select'),exportTimeZone);
        label.querySelector('select').addEventListener('change',e=>{exportTimeZone=e.target.value;if(preferences){preferences.exportTimeZone=exportTimeZone;persistPreferences();}document.querySelectorAll('.client-export-timezone select').forEach(select=>{select.value=exportTimeZone;select._aceSelectRefresh?.();});});
    });
    async function download(format, override) {
        const revision = accessRevision;
        if (busy || exportBusy || !hasAccess || (override?employeeProfileTotal===0:total===0)) return;
        const button = override ? $(format === 'PDF' ? 'clientEmployeePdf' : format === 'CSV' ? 'clientEmployeeCsv' : 'clientEmployeeExcel') : $(format === 'PDF' ? 'clientPdf' : format === 'CSV' ? 'clientCsv' : 'clientExcel');
        const originalExportMarkup = button.innerHTML;exportBusy=true;exportEnabled(false);
        button.disabled = true; button.setAttribute('aria-busy', 'true'); button.textContent = 'Preparing '+(format === 'XLSX' ? 'Excel' : format)+'…';
        try {
            const response = await window.ACEAuth.authorizedFetch('/v1/client/attendance/export', { method: 'POST', body: JSON.stringify({ ...(override || appliedFilters || filters()), format, exportTimeZone }) });
            if (!response.ok) { const error = await window.ACEAuth.responseBody(response); throw Object.assign(Error(error.error || 'Export unavailable'),{status:response.status}); }
            if (format === 'PDF') { const report=await response.json(); if(revision===accessRevision){renderPdf(report);window.ACEClientInteractions?.exportReady('PDF');} return; }
            const blob=await response.blob();if(revision!==accessRevision)return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = 'client-attendance.' + format.toLowerCase();
            document.body.appendChild(a); a.click(); a.remove(); window.ACEClientInteractions?.exportReady(format); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            if(error.status===401||error.status===403){++generation;busy=false;clear();$('clientRefresh').disabled=false;showState('error','Your export access changed. Refresh to check your project access.');}
            else $('clientMessage').textContent='Could not export. '+(error.message||'Please try again. Your displayed results are unchanged.');
        } finally { exportBusy=false;updateFilterNotice();button.innerHTML = originalExportMarkup; button.setAttribute('aria-busy', 'false'); if(override)button.disabled=employeeProfileTotal===0; }
    }
    let employeeProfilePerson=null,employeeProfileTotal=0;
    let employeeProfileId = null, employeeProfilePage = 1, employeeProfileArgs = null, employeeProfileGeneration = 0;
    function closeEmployeeProfile() {
        employeeProfileData=null;
        employeeProfileId = null; employeeProfileArgs = null;employeeProfilePerson=null;employeeProfileTotal=0; employeeProfileGeneration++;
        $('clientEmployeeDialog').close(); $('clientEmployeeRows').replaceChildren(); $('clientEmployeeIdentity').replaceChildren();
        $('clientEmployeeStats').replaceChildren(); $('clientEmployeeContent').hidden = true;
        $('printableReport').replaceChildren(); $('printableReport').hidden = true;
    }
    async function loadEmployeeProfile() {
        if (!employeeProfileId || !employeeProfileArgs) return;
        const generation = ++employeeProfileGeneration;
        $('clientEmployeeStatus').textContent = 'Loading attendance…'; $('clientEmployeeContent').hidden = true;
        try {
            const data = await window.ACEAuth.request('/v1/client/attendance/search', { method: 'POST', body: JSON.stringify({ ...employeeProfileArgs, page: employeeProfilePage }) });
            if (generation !== employeeProfileGeneration) return;
            if (!data.items.length && data.total > 0 && employeeProfilePage > 1) { employeeProfilePage = 1; return loadEmployeeProfile(); }
            employeeProfileData=data;renderEmployeeProfile(data);
        } catch { if (generation === employeeProfileGeneration) { $('clientEmployeeIdentity').replaceChildren(); $('clientEmployeeRows').replaceChildren(); $('clientEmployeeStats').replaceChildren(); $('clientEmployeeStatus').textContent = 'Attendance unavailable. Your access may have changed. Close this profile and refresh.'; } }
    }
    function renderEmployeeProfile(data){
            $('clientEmployeeRows').replaceChildren();
            employeeProfileTotal=data.total;
            $('clientEmployeeStats').hidden=!data.items.length;
            document.querySelectorAll('#clientEmployeeContent>.client-employee-history-heading,#clientEmployeeContent>.client-table-scroll,#clientEmployeeContent>.client-pagination').forEach(section=>section.hidden=!data.items.length);
            ['clientEmployeePdf','clientEmployeeCsv','clientEmployeeExcel'].forEach(id=>$(id).disabled=!data.total);
            const person = data.items[0]||employeeProfilePerson||{employee_name:'Employee'};
            $('clientEmployeeTitle').textContent = person.employee_name || 'Employee';
            $('clientEmployeeIdentity').innerHTML = '<span class="client-person-avatar">' + employeeAvatar(person) + '</span><div><strong>' + escape(person.employee_name || 'Employee') + '</strong><span>Attendance in projects shared with your account</span></div>';
            $('clientEmployeeStats').innerHTML = [['Shifts',data.shifts ?? data.total],['Worked time',hours(data.worked_seconds)],['Working now',data.active],['Late',data.late||0],['Absences',data.absences||0]].map(([label,value]) => '<article><div><span>' + label + '</span><strong>' + escape(value) + '</strong></div></article>').join('');
            $('clientEmployeeRows').innerHTML = data.items.map(row => '<tr><td data-label="Project"><span class="client-project-tag">' + escape(row.project_name) + '</span></td><td data-label="Planned">'+plannedTime(row)+'</td><td data-label="Clock in">' + actualTime(row) + '</td><td data-label="Clock out">' + actualTime(row,true) + '</td><td data-label="Hours comparison">'+hoursComparison(row)+'</td><td data-label="Status">'+attendanceBadge(row,true)+'</td><td data-label="Activities"><div class="client-profile-activities">' + (row.activities || []).map(a => activityTimeline(a, row.project_name)).join('') + '</div></td></tr>').join('');
            if(!data.items.length)$('clientEmployeeRows').innerHTML='<tr><td colspan="8" class="client-directory-empty">No attendance recorded in these projects and dates.</td></tr>';
            $('clientEmployeeStatus').textContent = data.total?'':'No attendance recorded for this period.'; $('clientEmployeeContent').hidden = false;
            $('clientEmployeePage').textContent = 'Page ' + employeeProfilePage + ' of ' + Math.max(1, Math.ceil(data.total / 25));
            $('clientEmployeePrevious').disabled = employeeProfilePage <= 1; $('clientEmployeeNext').disabled = employeeProfilePage * 25 >= data.total;
        updateDisplayLabels();
    }
    const activityTimeline = (activity, project) => {
        const start = Date.parse(activity.started_at), end = Date.parse(activity.ended_at);
        const active = !activity.ended_at;
        const seconds = active ? (Date.now()-start)/1000 : activity.duration_seconds == null ? (end-start)/1000 : Number(activity.duration_seconds);
        const stamp = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('en-GB', {timeZone:displayTimeZone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date(value)).replace(/\b(am|pm)\b/g,value=>value.toUpperCase()) : 'Not recorded';
        return '<section class="client-activity-timeline"><div class="client-activity-heading"><strong>'+escape(activity.description || 'Activity')+'</strong><span class="client-activity-duration" title="Duration · hours:minutes:seconds">'+(Number.isFinite(seconds)?activityClock(seconds):'—')+'</span></div><span class="client-activity-project">'+escape(activity.project_name || project || 'No project')+'</span><div class="client-activity-range"><span><small>Started · '+escape(zoneLabel())+'</small><time>'+escape(stamp(activity.started_at))+'</time></span><span><small>'+(active?'Status':'Ended · '+zoneLabel())+'</small>'+(active?'<span class="client-activity-live">In progress</span>':'<time>'+escape(stamp(activity.ended_at))+'</time>')+'</span></div></section>';
    };
    const activityClock = value => { const seconds = Math.max(0, Math.floor(Number(value) || 0)); return [Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(n => String(n).padStart(2,'0')).join(':'); };
    function openEmployeeProfile(id,person=null){
        employeeProfileId=id;employeeProfilePerson=person;employeeProfileTotal=0;employeeProfilePage=1;
        employeeProfileArgs={...(appliedFilters||filters()),employeeId:id,employeeIds:undefined,status:null,attendanceStatus:undefined,view:'shifts',page:1};
        $('clientEmployeeTitle').textContent=person?.employee_name||'Employee attendance';
        $('clientEmployeeScope').textContent=employeeProfileArgs.from+' to '+employeeProfileArgs.to+' · Local date range · '+zoneLabel();
        ['clientEmployeePdf','clientEmployeeCsv','clientEmployeeExcel'].forEach(id=>$(id).disabled=true);
        $('clientEmployeeDialog').showModal();void loadEmployeeProfile();
    }
    $('clientRows').addEventListener('click', e => {const trigger=e.target.closest('[data-employee]');if(trigger)openEmployeeProfile(trigger.dataset.employee,rows.find(row=>row.user_id===trigger.dataset.employee));});
    $('clientEmployeeClose').addEventListener('click', closeEmployeeProfile);
    $('clientEmployeeDialog').addEventListener('close', closeEmployeeProfile);
    $('clientEmployeePrevious').addEventListener('click', () => { if (employeeProfilePage > 1) { employeeProfilePage--; void loadEmployeeProfile(); } });
    $('clientEmployeeNext').addEventListener('click', () => { employeeProfilePage++; void loadEmployeeProfile(); });
    for (const [id,format] of [['clientEmployeePdf','PDF'],['clientEmployeeCsv','CSV'],['clientEmployeeExcel','XLSX']]) $(id).addEventListener('click', () => { if (employeeProfileArgs) void download(format,employeeProfileArgs); });
    function renderPdf(data) {
        const zone=zones.normalize(data.exportTimeZone);
        const time=value=>value?new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true,timeZoneName:'shortOffset'}).format(new Date(value)).replace(/\b(am|pm)\b/g,value=>value.toUpperCase()):'—';
        const report = $('printableReport'); report.replaceChildren();
        const add = (tag,text,parent = report,className) => { const node = document.createElement(tag); node.textContent = text; if (className) node.className = className; parent.appendChild(node); return node; };
        const section = title => { const block = add('section','',report,'print-report-table'); add('h2',title,block); return block; };
        add('h1','ACE · Attendance report');
        add('p','Period: '+data.from+' – '+data.to+' · Date filters use '+zones.label(data.timeZone||'Asia/Manila')+' · '+(data.timeZone||'Asia/Manila')+'.');
        add('p','Generated: '+time(new Date().toISOString()));
        const open=(data.activity_items||[]).filter(row=>row.clock_in_at&&!row.clock_out_at).length;
        add('p',(data.activity_items||[]).length+' shifts · '+open+' open shifts');
        if(open)add('p','Provisional totals include open shifts. Imported open shifts may need review.');
        add('p','Times shown in '+(zones.label(zone)+' · '+zone),report);
        if (data.export_view === 'employees') {
            const block = section('Employee totals'),total = add('p','',block); add('strong','Total worked: ',total); total.append(document.createTextNode(hours(data.worked_seconds)));
            const table = add('table','',block), head = add('tr','',add('thead','',table)), body = add('tbody','',table);
            ['Employee','Projects','Shifts','Working now','Worked','Planned','Late','Absences'].forEach(text => add('th',text,head));
            data.items.forEach(row => { const tr = add('tr','',body); [row.employee_name,(row.project_names || []).join(', '),row.shifts,row.active,hours(row.worked_seconds),hours(row.planned_seconds||0),row.late||0,row.absences||0].forEach(text => add('td',String(text ?? ''),tr)); });
        }
        const block = section('Time entry details'),total = add('p','',block); add('strong','Total worked: ',total); total.append(document.createTextNode(hours(data.worked_seconds)));
        const table = add('table','',block), head = add('tr','',add('thead','',table)), body = add('tbody','',table);
        ['Employee','Project','Planned','Clock in','Clock out','Worked','Difference','Status'].forEach(text => add('th',text,head));
        (data.activity_items || []).forEach(row => {
            const tr = add('tr','',body); [row.employee_name,row.project_name,row.planned_start_at?time(row.planned_start_at)+' – '+time(row.planned_end_at):'—',row.clock_in_at?time(row.clock_in_at):'—',row.clock_out_at?time(row.clock_out_at):row.clock_in_at?'Active':'—',hours(row.worked_seconds),difference(row),window.ACEClientReportStatus.label(row,data.history!==false)].forEach(text => add('td',text,tr));
            if (row.activities?.length) { const activityRow = add('tr','',body,'print-activity-row'),cell = add('td','',activityRow); cell.colSpan = 8;
                row.activities.forEach(a => { const line = add('div','',cell,'print-activity-line'); add('span',row.project_name || 'No project',line); add('span',a.description,line); add('span',activityClock(a.ended_at ? a.duration_seconds : (Date.now()-Date.parse(a.started_at))/1000) + (a.ended_at ? '' : ' · Active'),line); });
            }
        });
        report.hidden = false; document.body.classList.add('printing-report');
        window.setTimeout(() => window.print(),50);
    }
    window.addEventListener('afterprint', () => { document.body.classList.remove('printing-report'); $('printableReport').hidden = true; $('printableReport').replaceChildren(); });
    function syncClientNavigation(){
        const target=pageRoutes[directoryMode?'employees':mode==='ACTIVE'?'today':'history'];
        document.querySelectorAll('.app-sidebar .shell-link').forEach(link=>{
            const active=new URL(link.href,location.href).pathname.replace(/\/$/,'')===target;
            link.classList.toggle('active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
        });
    }
    document.addEventListener('click',e=>{
        const link=e.target.closest?.('.app-sidebar a[href],.shell-topbar a[href]');if(!link||e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        const destination=new URL(link.href,location.href);
        if(destination.pathname==='/client-dashboard'&&destination.searchParams.get('account')==='1'){
            e.preventDefault();e.stopImmediatePropagation();window.ACECloseMobileNavigation?.({restoreFocus:false});$('clientAccountDetails').click();
        }
    },true);
    function setDirectoryLayout(){
        syncClientNavigation();
        $('clientPageTitle').textContent=directoryMode?'Employees':mode==='ACTIVE'?'Today’s attendance':'Attendance history';
        $('clientDirectoryPanel').hidden=!directoryMode;
        $('clientResults').hidden=directoryMode;$('clientAttendanceStats').hidden=directoryMode;
        $('clientCountHint').hidden=directoryMode||mode!=='ACTIVE';if(directoryMode)$('clientQuickFilterStatus').hidden=true;
        document.querySelectorAll('#clientFilters>label').forEach(label=>label.hidden=directoryMode||(label.hasAttribute('data-history')&&mode==='ACTIVE'));
        updateCustomDates();updateDisplayLabels();
        syncEmployeePickerVisibility();
    }
    function syncEmployeePickerVisibility(){const history=!directoryMode&&mode!=='ACTIVE';$('clientEmployeeMulti').hidden=!history;$('clientEmployee').closest('label').hidden=directoryMode||history;if(!history)employeePicker?.close();}
    function updateCustomDates(){for(const id of ['clientFrom','clientTo'])$(id).closest('label').hidden=directoryMode||mode==='ACTIVE';}
    async function loadDirectory(current){
        const requestSelection=selectionKey();
        $('clientDirectoryRows').innerHTML=Array.from({length:4},()=>'<tr aria-hidden="true"><td><span class="client-skeleton-cell client-skeleton-person"></span></td><td><span class="client-skeleton-cell"></span></td></tr>').join('');
        const data=await window.ACEAuth.request('/v1/client/employees/search',{method:'POST',body:JSON.stringify({projectIds:selectedProjects.length?selectedProjects:undefined,search:$('clientDirectorySearch').value.trim(),page:directoryPage})});
        if(current!==generation)return;
        if(!data.items.length&&data.total>0&&directoryPage>1){directoryPage=1;return refresh();}
        rememberApplied(requestSelection);directoryRows=data.items;directoryTotal=data.total;
        $('clientState').hidden=true;$('clientWorkspace').hidden=false;setResultsLoading(false);setDirectoryLayout();
        $('clientDirectoryRows').innerHTML=data.items.length?data.items.map(row=>'<tr><td data-label="Employee"><div class="client-person"><span class="client-person-avatar" aria-hidden="true">'+employeeAvatar(row)+'</span><button type="button" class="client-employee-link" data-directory-employee="'+escape(row.user_id)+'">'+escape(row.employee_name||'Employee')+'</button></div></td><td data-label="Projects"><div class="client-directory-projects">'+row.project_names.map(name=>'<span class="client-project-tag">'+escape(name)+'</span>').join('')+'</div></td></tr>').join(''):'<tr><td colspan="2" class="client-directory-empty">'+($('clientDirectorySearch').value.trim()?'No employees match your search. Try another name.':'No current employees are assigned to these projects yet.')+'</td></tr>';
        $('clientDirectoryPage').textContent=data.total?((directoryPage-1)*25+1)+'–'+Math.min(directoryPage*25,data.total)+' of '+data.total+' employees':'0 employees';
        $('clientDirectoryPrevious').disabled=directoryPage<=1;$('clientDirectoryNext').disabled=directoryPage*25>=data.total;
        markRefreshed(data);
    }
    $('clientDirectoryTab').addEventListener('click',()=>{if(fixedPage){navigateClientPage('employees');return;}directoryMode=true;directoryPage=1;for(const id of ['clientNow','clientHistory','clientDirectoryTab']){$(id).classList.toggle('is-active',id==='clientDirectoryTab');$(id).setAttribute('aria-pressed',String(id==='clientDirectoryTab'));}setDirectoryLayout();void refresh();});
    $('clientDirectorySearchForm').addEventListener('submit',e=>{e.preventDefault();directoryPage=1;void refresh();});
    $('clientDirectorySearch').addEventListener('search',()=>{directoryPage=1;void refresh();});
    $('clientDirectoryPrevious').addEventListener('click',()=>{if(directoryPage>1){directoryPage--;void refresh();}});
    $('clientDirectoryNext').addEventListener('click',()=>{if(directoryPage*25<directoryTotal){directoryPage++;void refresh();}});
    $('clientDirectoryRows').addEventListener('error',e=>{const image=e.target;if(!image.matches?.('.client-person-avatar img'))return;const name=image.closest('.client-person').querySelector('[data-directory-employee]').textContent;image.parentNode.textContent=name.trim().split(/\s+/).map(word=>Array.from(word)[0]).slice(0,2).join('');},true);
    $('clientDirectoryRows').addEventListener('click',e=>{const trigger=e.target.closest('[data-directory-employee]');if(trigger)openEmployeeProfile(trigger.dataset.directoryEmployee,directoryRows.find(row=>row.user_id===trigger.dataset.directoryEmployee));});
    function updateAccessLabels(projects) {
        window.ACEUpdateClientShellAccess?.(projects);
        const planning=projects.filter(p=>p.access_level==='VIEW_PLAN').length;
        const label=!projects.length?'No project access':planning?'View & plan':'View only';
        $('clientAccessBadge').textContent=label;
        $('clientMenuPermissions').textContent=accountRole+' · '+label;
        $('clientProfileRole').textContent=accountRole;
        $('clientPlanShifts').hidden=!planning;
        $('clientProfileAccess').textContent=!projects.length?'No projects are currently assigned.':
            'View attendance in '+projects.length+' project'+(projects.length===1?'':'s')+'. '+
            (planning?'Plan shifts in '+planning+' project'+(planning===1?'':'s')+'. ':'')+'Recorded attendance cannot be edited.';
        $('clientHelpPermissions').textContent=planning?
            'You can view hours, activities and exports for assigned projects. You can plan shifts only in projects marked View & plan. You cannot edit recorded attendance or manage employee accounts.':
            'You can view hours, activities and exports for assigned projects. You cannot plan shifts, edit recorded attendance or manage employee accounts.';
    }
    function renderProjectChoices() {
        $('clientProjectLabel').textContent = selectedProjects.length ? selectedProjects.length + ' project' + (selectedProjects.length === 1 ? '' : 's') : 'All assigned projects';
        $('clientProjectChoices').innerHTML = projectsList.map(p => '<label><input type="checkbox" value="' + escape(p.id) + '"' + (selectedProjects.includes(p.id) ? ' checked' : '') + '><span>' + escape(p.name) + ' · '+(p.access_level==='VIEW_PLAN'?'View & plan':'View only')+(p.is_active ? '' : ' · inactive') + '</span></label>').join('');
    }
    $('clientProjectChoices').addEventListener('change', e => {
        if (e.target.type !== 'checkbox' || !projectsList.some(project=>project.id===e.target.value)) return;
        selectedProjects = e.target.checked ? [...new Set([...selectedProjects, e.target.value])] : selectedProjects.filter(id => id !== e.target.value);
        $('clientEmployee').value = '';employeePicker?.reset(); renderProjectChoices();
        [...($('clientProjectChoices').querySelectorAll?.('input') || [])].find(input => input.value === e.target.value)?.focus({ preventScroll: true });
    });
    $('clientProjectsDone').addEventListener('click', () => { $('clientProjectPicker').open = false; $('clientProjectLabel').focus(); });
    document.addEventListener('click', e => { if (!$('clientProjectPicker').contains(e.target)) $('clientProjectPicker').open = false; });
    $('clientProjectPicker').addEventListener('keydown', e => { if (e.key === 'Escape') { $('clientProjectPicker').open = false; $('clientProjectLabel').focus(); } });
    $('clientAllProjects').addEventListener('click', () => { selectedProjects = []; $('clientEmployee').value = '';employeePicker?.reset(); renderProjectChoices(); });
    $('clientView').addEventListener('change', () => { updateSortChoices();page = 1; void refresh(); });
    function applyDatePreset(){
        const now = new Date(day() + 'T00:00:00Z'), from = new Date(now), to = new Date(now);
        const preset = $('clientPeriod').value;
        if (preset === 'custom') return;
        if (preset === 'yesterday') { from.setUTCDate(from.getUTCDate() - 1); to.setUTCDate(to.getUTCDate() - 1); }
        if (preset === 'week') from.setUTCDate(from.getUTCDate() - from.getUTCDay());
        if (preset === 'month') from.setUTCDate(1);
        if (preset === 'last-month') { from.setUTCDate(1); from.setUTCMonth(from.getUTCMonth() - 1); to.setUTCDate(0); }
        $('clientFrom').value = from.toISOString().slice(0,10); $('clientTo').value = to.toISOString().slice(0,10); window.ACEClientDates?.refresh();
    }
    $('clientPeriod').addEventListener('change',()=>{updateCustomDates();applyDatePreset();});
    for (const id of ['clientFrom','clientTo']) $(id).addEventListener('change', () => { $('clientPeriod').value = 'custom'; $('clientPeriod')._aceSelectRefresh?.(); });
    function updateMetricLabels(){const labels=mode==='ACTIVE'?['On shift','Not arrived','Late','Finished today']:['Employees','Shifts','Worked time','Working now'];document.querySelectorAll('#clientWorkspace>.client-stats .client-kpi:not([data-attendance-quick="NO_SHOW"])>div>span').forEach((node,i)=>node.textContent=labels[i]);}
    const quickLabels={ON_SHIFT:'On shift',NOT_ARRIVED:'Not arrived',LATE:'Late',NO_SHOW:'No-show',FINISHED_TODAY:'Finished today'};
    function updateHistoryStatusChoices(){
        const select=$('clientAttendanceStatus'),value=select.value,history=mode!=='ACTIVE';
        const choices=[['','All statuses'],['ON_TIME','On time'],['LATE','Late'],['NO_SHOW','No-show'],['UNSCHEDULED','Unscheduled'],['PLANNED','Scheduled'],['WAITING','Waiting'],['ON_SHIFT','On shift'],['NOT_ARRIVED','Not arrived'],['FINISHED_TODAY','Finished today']].filter(([key])=>!history||!window.ACEClientReportStatus.removed.includes(key));
        select.innerHTML=choices.map(([key,text])=>'<option value="'+key+'">'+text+'</option>').join('');select.value=choices.some(([key])=>key===value)?value:'';select._aceSelectRefresh?.();
    }
    function updateQuickFilterState(){
        updateHistoryStatusChoices();syncEmployeePickerVisibility();
        const selected=$('clientAttendanceStatus').value;
        $('clientNoShowMetric').hidden=mode!=='ACTIVE';$('clientCountHint').hidden=mode!=='ACTIVE';
        document.querySelectorAll('[data-attendance-quick]').forEach(button=>{button.disabled=mode!=='ACTIVE';button.setAttribute('aria-pressed',String(mode==='ACTIVE'&&selected===button.dataset.attendanceQuick));});
        $('clientQuickFilterStatus').hidden=mode!=='ACTIVE'||!quickLabels[selected];
        $('clientQuickFilterLabel').textContent=quickLabels[selected]?'Showing: '+quickLabels[selected]:'';
    }
    document.querySelectorAll('[data-attendance-quick]').forEach(button=>button.addEventListener('click',()=>{
        if(busy||mode!=='ACTIVE')return;
        $('clientAttendanceStatus').value=$('clientAttendanceStatus').value===button.dataset.attendanceQuick?'':button.dataset.attendanceQuick;
        $('clientAttendanceStatus')._aceSelectRefresh?.();page=1;updateQuickFilterState();void refresh();
    }));
    $('clientClearQuickFilter').addEventListener('click',()=>{if(busy)return;$('clientAttendanceStatus').value='';$('clientAttendanceStatus')._aceSelectRefresh?.();page=1;updateQuickFilterState();void refresh();});
    updateMetricLabels();
    $('clientFrom').value = day().slice(0, 8) + '01'; $('clientTo').value = day();
    function resetClientFilters(){
        selectedProjects=[];employeePicker?.reset();page=directoryPage=1;$('clientEmployee').value='';$('clientAttendanceStatus').value='';$('clientPeriod').value='month';$('clientFrom').value=day().slice(0,8)+'01';$('clientTo').value=day();$('clientDirectorySearch').value='';$('clientSort').value=$('clientView').value==='employees'?'name_asc':'latest';
        for(const id of ['clientEmployee','clientAttendanceStatus','clientPeriod','clientSort'])$(id)._aceSelectRefresh?.();
        renderProjectChoices();updateCustomDates();window.ACEClientDates?.refresh();void refresh();
    }
    $('clientResetFilters').addEventListener('click',resetClientFilters);
    for(const name of ['input','change'])$('clientFilters').addEventListener(name,updateFilterNotice);
    $('clientProjectChoices').addEventListener('change',updateFilterNotice);
    $('clientAllProjects').addEventListener('click',updateFilterNotice);
    $('clientDirectorySearch').addEventListener('input',updateFilterNotice);
    $('clientFilters').addEventListener('submit', e => { e.preventDefault();directoryPage=1; $('clientProjectPicker').open = false;employeePicker?.close(); page = 1; void refresh(); });
    $('clientRefresh').addEventListener('click', () => void refresh());
    $('clientStateAction').addEventListener('click', () => void refresh());
    for (const [id, value] of [['clientNow', 'ACTIVE'], ['clientHistory', null]]) $(id).addEventListener('click', () => {
        if(fixedPage){navigateClientPage(value==='ACTIVE'?'today':'history');return;}
        directoryMode=false;setDirectoryLayout();mode = value; page = 1; updateMetricLabels();updateQuickFilterState();
        for (const tab of ['clientNow', 'clientHistory','clientDirectoryTab']) { $(tab).classList.toggle('is-active', tab === id); $(tab).setAttribute('aria-pressed', String(tab === id)); }
        document.querySelectorAll('[data-history]').forEach(el => el.hidden = mode === 'ACTIVE');
        $('clientTableTitle').textContent = mode ? 'Today’s attendance' : 'Attendance history'; void refresh();
    });
    $('clientEmptyAction').addEventListener('click', () => {
        if(mode==='ACTIVE'&&quickLabels[$('clientAttendanceStatus').value]){$('clientClearQuickFilter').click();return;}
        if (mode === 'ACTIVE') { $('clientHistory').click(); return; }
        resetClientFilters();
    });
    $('clientPrevious').addEventListener('click', () => { if (page > 1) { page--; void refresh(); } });
    $('clientNext').addEventListener('click', () => { if (page * 25 < total) { page++; void refresh(); } });
    $('clientPdf').addEventListener('click', () => void download('PDF'));
    $('clientCsv').addEventListener('click', () => void download('CSV')); $('clientExcel').addEventListener('click', () => void download('XLSX'));
    let activityTrigger = null;
    const openActivities = e => {
        const trigger = e.target.closest('[data-activities]'); if (!trigger || !trigger.isConnected) return;
        const record = rows[Number(trigger.dataset.activities)]; if (!record) return;
        if (activityTrigger === trigger && $('clientActivityDialog').matches(':popover-open')) { hideActivities(); return; }
        activityTrigger?.setAttribute('aria-expanded', 'false'); activityTrigger = trigger; trigger.setAttribute('aria-expanded', 'true');
        $('clientActivityList').innerHTML = record.activities.map(a => activityTimeline(a, record.project_name)).join('');
        const popover = $('clientActivityDialog');
        if (!popover.matches(':popover-open')) popover.showPopover();
        const anchor = trigger.getBoundingClientRect(), width = Math.min(440, innerWidth - 24);
        popover.style.width = width + 'px';
        popover.style.left = Math.max(12, Math.min(anchor.left, innerWidth - width - 12)) + 'px';
        const height = Math.min(popover.scrollHeight, 360);
        popover.style.top = (innerHeight - anchor.bottom >= height + 20 ? anchor.bottom + 8 : Math.max(12, anchor.top - height - 8)) + 'px';
    };
    $('clientRows').addEventListener('error', event => {
        const image = event.target;
        if (!image.matches?.('.client-person-avatar img')) return;
        const name = image.closest('.client-person').querySelector('[data-employee]').textContent;
        image.parentNode.textContent = name.trim().split(/\s+/).map(part => Array.from(part)[0]).slice(0, 2).join('');
    }, true);
    const hideActivities = () => $('clientActivityDialog').hidePopover();
    $('clientRows').addEventListener('click', e => { if (e.target.closest('[data-activities]')) { openActivities(e); if ($('clientActivityDialog').matches(':popover-open')) $('clientCloseActivities').focus(); } });
    $('clientActivityDialog').addEventListener('toggle', () => {
        if ($('clientActivityDialog').matches(':popover-open')) return;
        const previous = activityTrigger; activityTrigger = null;
        previous?.setAttribute('aria-expanded', 'false');
        if ($('clientActivityDialog').contains(document.activeElement) || document.activeElement === document.body) previous?.isConnected && previous.focus();
    });
    window.addEventListener('resize', hideActivities);
    document.addEventListener('scroll', event => { if (!event.target.closest?.('#clientActivityDialog')) hideActivities(); }, true);
    $('clientCloseActivities').addEventListener('click', hideActivities);
    const accountButton = $('clientAccountButton');
    const accountMenu = $('clientAccountMenu');
    const closeAccountMenu = () => { if (accountMenu.matches(':popover-open')) accountMenu.hidePopover(); };
    accountMenu.addEventListener('beforetoggle', event => {
        const opening = event.newState === 'open';
        accountButton.setAttribute('aria-expanded', String(opening));
        if (opening) {
            const bounds = accountButton.getBoundingClientRect();
            const width = Math.min(300, window.innerWidth - 32);
            accountMenu.style.width = width + 'px';
            accountMenu.style.left = Math.max(16, Math.min(bounds.right - width, window.innerWidth - width - 16)) + 'px';
            accountMenu.style.top = bounds.bottom + 10 + 'px';
        }
    });
    accountMenu.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); closeAccountMenu(); (document.querySelector('.shell-topbar-user-button')||accountButton).focus(); }
    });
    window.addEventListener('resize', closeAccountMenu);
    window.addEventListener('scroll', closeAccountMenu, { passive: true });
    $('clientAccountDetails').addEventListener('click', () => { appearance=readAppearance();applyAppearance();closeAccountMenu(); $('clientAccountDialog').showModal(); });
    $('clientCloseAccount').addEventListener('click', () => { $('clientAccountDialog').close(); accountButton.focus(); });
    $('clientAccountHelp').addEventListener('click', () => { closeAccountMenu(); $('clientHelpDialog').showModal(); });
    $('clientCloseHelp').addEventListener('click', () => { $('clientHelpDialog').close(); accountButton.focus(); });
    $('clientAccountDialog').addEventListener('close', () => accountButton.focus());
    $('clientHelpDialog').addEventListener('close', () => accountButton.focus());
    const deviceTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    let appearance = 'light';
    const readAppearance = () => {
        try {
            const preferences = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
            if (['light', 'dark', 'system'].includes(preferences.theme)) return preferences.theme;
            const previousClientTheme = localStorage.getItem('ace_client_appearance');
            if (['light', 'dark', 'system'].includes(previousClientTheme)) {
                localStorage.setItem('ace_appearance_preferences', JSON.stringify({ ...preferences, theme: previousClientTheme }));
                localStorage.removeItem('ace_client_appearance');
                return previousClientTheme;
            }
        } catch { /* Appearance must still work when storage is unavailable. */ }
        return 'light';
    };
    const applyAppearance = () => {
        document.documentElement.dataset.themePreference = appearance;
        document.documentElement.dataset.theme = appearance === 'system' ? (deviceTheme?.matches ? 'dark' : 'light') : appearance;
        $('clientAppearance').value = appearance;
    };
    appearance = readAppearance();
    applyAppearance();
    deviceTheme?.addEventListener('change', applyAppearance);
    window.addEventListener('storage', event => {
        if (event.key === 'ace_appearance_preferences') { appearance = readAppearance(); applyAppearance(); }
    });
    $('clientAppearance').addEventListener('change', () => {
        appearance = $('clientAppearance').value;
        applyAppearance();
        try {
            const preferences = JSON.parse(localStorage.getItem('ace_appearance_preferences') || '{}');
            localStorage.setItem('ace_appearance_preferences', JSON.stringify({ ...preferences, theme: appearance }));
            window.dispatchEvent(new CustomEvent('ace:appearance-saved'));
        } catch { /* The selected theme still works for this session. */ }
    });
    $('clientSignOut').addEventListener('click', async () => {
        try { await window.ACEAuth.request('/v1/auth/session-end', { method: 'POST' }); await (await window.ACEAuth.client()).auth.signOut(); localStorage.removeItem('ace_current_user'); sessionStorage.removeItem('ace_login_audited'); window.location.replace('/login'); }
        catch (e) { $('clientMessage').textContent = 'Couldn’t sign out. Please try again.'; }
    });
    function updateAccountIdentity(profile) {
            const name = profile.full_name || 'Client';
            $('clientName').textContent = $('clientMenuName').textContent = $('clientProfileName').textContent = name;
            $('clientMenuEmail').textContent = $('clientProfileEmail').textContent = profile.email || 'Email not available';
            const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
            for (const id of ['clientAvatar', 'clientProfileAvatar']) {
                const avatar = $(id); avatar.textContent = initials;
                if (!profile.profile_picture_url) continue;
                let url; try { url = new URL(profile.profile_picture_url); } catch { continue; }
                if (url.protocol !== 'https:') continue;
                const image = document.createElement('img');
                image.alt = ''; image.referrerPolicy = 'no-referrer';
                image.addEventListener('error', () => { if (image.parentNode === avatar) avatar.textContent = initials; }, { once: true });
                image.src = url.href; avatar.replaceChildren(image);
            }
            accountButton.setAttribute('aria-label', 'Account options for ' + name);
    }
    function invalidateAccess(projects) {
        accessRevision++;generation++;busy=false;employeePicker?.reset();clear();
        projectsList=projects;updateAccessLabels(projects);pruneRememberedProjects(projects);selectedProjects=selectedProjects.filter(id=>projects.some(p=>p.id===id));
        hasAccess=projects.length>0;renderProjectChoices();
        $('clientEmployee').innerHTML='<option value="">All employees</option>';
        $('clientActivityList')?.replaceChildren();
        $('clientRefresh').disabled=false;
        showState(hasAccess?'error':'no-access',hasAccess?'Your access changed. Refresh to load attendance for the projects you can still view.':'Your attendance access was removed. Contact your administrator if you need access again.');
        $('clientMessage').textContent='';
    }
    async function checkAccess() {
        if(checkingAccess||document.hidden)return;
        checkingAccess=true;
        try { const projects=await window.ACEAuth.request('/v1/client/projects');
            if(accessKey(projects)!==accessKey(projectsList))invalidateAccess(projects);
        } catch(e) { if(e.status===401||e.status===403)invalidateAccess([]); }
        finally { checkingAccess=false; }
    }
    let accessTimer;
    function watchAccess(){clearTimeout(accessTimer);accessTimer=setTimeout(async()=>{await checkAccess();watchAccess();},5000);}
    window.addEventListener('focus',()=>{updateFreshness();void checkAccess();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkAccess();});
    window.addEventListener('pagehide',()=>clearTimeout(accessTimer));
    window.addEventListener('pageshow',()=>{if(accessTimer){void checkAccess();watchAccess();}});
    $('clientDisplayTimeZone').addEventListener('change',()=>{
        displayTimeZone=zones.normalize($('clientDisplayTimeZone').value);zones.save(preferenceOwner,displayTimeZone);
        exportTimeZone=displayTimeZone;document.querySelectorAll('.client-export-timezone select').forEach(select=>{select.value=exportTimeZone;select._aceSelectRefresh?.();});
        if(preferences){preferences.displayTimeZone=displayTimeZone;preferences.exportTimeZone=exportTimeZone;persistPreferences();}
        hideActivities();applyDatePreset();page=1;lastAttendanceData=null;employeeProfileData=null;employeeProfileArgs=null;$('clientEmployeeDialog')?.close();updateDisplayLabels();updateFilterNotice();void refresh();
    });
    let freshnessTimer=window.setInterval(updateFreshness,30000);
    window.addEventListener('pagehide',()=>window.clearInterval?.(freshnessTimer));
    window.addEventListener('pageshow',()=>{window.clearInterval?.(freshnessTimer);freshnessTimer=window.setInterval(updateFreshness,30000);updateFreshness();});
    const initialView=fixedPage||new URLSearchParams(window.location.search||'').get('view');
    if(initialView==='history')mode=null;
    if(initialView==='employees')directoryMode=true;
    document.querySelectorAll('[data-history]').forEach(node=>node.hidden=directoryMode||mode==='ACTIVE');
    $('clientTableTitle').textContent=$('clientView').value==='employees'?'Employee totals':'Shift list';
    updateSortChoices();setDirectoryLayout();updateMetricLabels();updateQuickFilterState();
    (async () => {
        try {
            const { profile } = await window.ACEAuth.request('/v1/me');
            if (!['CLIENT','USER'].includes(profile.role)) { window.location.replace(profile.role === 'ADMIN' ? '/admin-dashboard' : '/user-dashboard'); return; }
            if (profile.status !== 'ACTIVE') { showState('error', 'Your account is not active. Contact your administrator.'); return; }
            if(profile.role==='USER'){document.querySelector('.client-brand small').textContent='Manager account';document.querySelector('.client-account-label small').textContent='Manager';document.querySelector('.client-menu-identity small').textContent='Campaign manager';const back=document.createElement('a');back.href='/user-dashboard';back.className='client-manager-back';back.textContent='My dashboard';$('clientAccountMenu').appendChild(back);}
            if(!restorePreferences(profile))return;
            window.ACEMountClientShell?.(profile);
            accountRole=profile.role==='USER'?'Campaign manager':'Client';
            updateAccountIdentity(profile);if(window.location.search&&new URLSearchParams(window.location.search).get('account')==='1')$('clientAccountDialog').showModal();
            const requested=fixedPage||new URLSearchParams(window.location.search).get('view');
            if(requested==='employees'){directoryMode=true;setDirectoryLayout();}
            if(requested==='history'){mode=null;updateMetricLabels();document.querySelectorAll('[data-history]').forEach(el=>el.hidden=false);$('clientTableTitle').textContent='Attendance history';}
            const activeTab=directoryMode?'clientDirectoryTab':mode==='ACTIVE'?'clientNow':'clientHistory';
            for(const id of ['clientNow','clientHistory','clientDirectoryTab']){$(id).classList.toggle('is-active',id===activeTab);$(id).setAttribute('aria-pressed',String(id===activeTab));}
            syncClientNavigation();await refresh();watchAccess();
        } catch (e) { showState('error', 'Sign in again to view employee attendance.'); }
    })();
})();
