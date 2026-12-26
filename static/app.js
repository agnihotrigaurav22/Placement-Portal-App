const { createApp, ref, reactive, computed, onMounted, watch, nextTick } = Vue;
const { createRouter, createWebHistory, useRouter, useRoute } = VueRouter;

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!calm) document.documentElement.classList.add('motion');

/* Session, messages and talking to the server */
const me = reactive({ token: localStorage.getItem('token') || '', role: localStorage.getItem('role') || '', name: localStorage.getItem('name') || '' });
const HOME = { student: '/student/drives', company: '/company/drives', admin: '/admin/dashboard' };
const toast = ref('');
let toastTimer;
function say(message) { toast.value = message; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.value = ''; }, 4200); }

function signIn(data) {
  Object.assign(me, { token: data.access_token, role: data.role, name: data.name });
  for (const k of ['token', 'role', 'name']) localStorage.setItem(k, me[k]);
}
function signOut() { Object.assign(me, { token: '', role: '', name: '' }); for (const k of ['token', 'role', 'name']) localStorage.removeItem(k); }

async function send(method, url, body) {
  const res = await fetch('/api' + url, {
    method, signal: AbortSignal.timeout(15000), headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(me.token ? { Authorization: `Bearer ${me.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && me.token && !url.startsWith('/auth/login')) { signOut(); router.push('/'); }
  return res;
}
async function api(method, url, body) {
  const res = await send(method, url, body).catch(() => { throw new Error("The server didn't answer. Check your connection and try again."); }), data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.msg || 'Something went wrong. Try again.');
  return data;
}
async function attempt(work) { try { return await work(); } catch (e) { say(e.message); } }
const opening = ref('');
async function tryAs(role) {
  if (opening.value) return;
  opening.value = role;
  await attempt(async () => { signIn(await api('POST', `/auth/demo/${role}`)); await router.push(HOME[role]); });
  opening.value = '';
}

/* Dates */
const day = iso => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const when = iso => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const localInput = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
function left(iso) {
  const days = Math.ceil((new Date(iso) - Date.now()) / 864e5);
  return days < 1 ? 'Closed' : days === 1 ? 'Closes today' : `${day(iso)}, ${days} days left`;
}

const PAPERS = ['--yellow', '--blue', '--white', '--pink', '--green'], TILTS = [-1.6, 1.1, -.7, 1.9, -1.2, .8, 1.5, -1.9];
const paper = (n, m = n) => ({ '--paper': `var(${PAPERS[n % PAPERS.length]})`, '--tilt': `${TILTS[m % TILTS.length]}deg` });

const Notice = {
  props: { d: Object, n: Number, off: Boolean, brief: Boolean }, setup: () => ({ paper, left }),
  template: `<article class="slot" :class="{ off }" :aria-hidden="off || null"><span class="pin"></span>
    <div class="note" :style="paper(n)"><span class="who">{{ d.company_name }}</span><h3>{{ d.job_title || 'Job title' }}</h3>
      <p v-if="!brief">{{ d.job_description }}</p>
      <dl><dt>CGPA</dt><dd class="num">{{ d.min_cgpa || 0 }} or more</dd><dt>Open to</dt><dd>{{ d.branches.join(', ') === 'Any' ? 'Every branch' : d.branches.join(', ') }}</dd><template v-if="!brief && d.application_deadline"><dt>Deadline</dt><dd>{{ left(d.application_deadline) }}</dd></template></dl>
      <slot></slot></div></article>`,
};

const Home = {
  components: { Notice },
  setup() {
    const drives = ref([]), cgpa = ref(8.6), branch = ref('CSE'), names = ['CSE', 'Data Science', 'ECE', 'IT', 'EEE', 'Mechanical', 'Civil'];
    const fits = d => cgpa.value >= d.min_cgpa && (d.branches.includes('Any') || d.branches.includes(branch.value));
    onMounted(() => attempt(async () => { drives.value = (await api('GET', '/drives')).slice(0, 8); }));
    return { drives, cgpa, branch, names, fits, open: computed(() => drives.value.filter(fits).length), tryAs, opening };
  },
  template: `<section class="hero felt"><div class="wrap">
      <div class="hero-top"><div><h1>Only see the jobs you can actually apply for</h1>
        <div class="go"><button class="btn light" :aria-busy="opening === 'student'" @click="tryAs('student')">Try it as a student</button><button class="btn ghost" :aria-busy="opening === 'company'" @click="tryAs('company')">As a company</button><button class="btn ghost" :aria-busy="opening === 'admin'" @click="tryAs('admin')">As the placement office</button></div></div>
        <div class="dials">
          <div><label for="cgpa">Your CGPA <output class="num">{{ (+cgpa).toFixed(1) }}</output></label><input id="cgpa" type="range" min="5" max="10" step="0.1" v-model.number="cgpa"></div>
          <div><label for="branch">Your branch</label><select id="branch" v-model="branch"><option v-for="b in names">{{ b }}</option></select></div>
          <p aria-live="polite"><strong>{{ open }} of {{ drives.length }}</strong> jobs are open to you.</p>
        </div></div>
      <div class="board"><Notice v-for="(d, i) in drives" :key="d.id" :d="d" :n="i" :off="!fits(d)" brief /></div>
    </div></section>
    <section class="wrap parts">
      <div><h2>Students apply once and watch it move</h2><p>Every notice says whether you qualify, and if you don't, exactly why. After you apply, you can follow each application from the first step to the offer letter.</p></div>
      <div><h2>Companies hire from one board</h2><p>Drag a student from applied to shortlisted to selected, book the interview and write the offer in the same place.</p></div>
      <div><h2>The placement office decides</h2><p>No company or job reaches students until it has been approved.</p></div>
    </section>`,
};

const DemoSide = {
  setup: () => ({ tryAs, opening }),
  template: `<div class="felt"><h2>Just looking? You don't need an account.</h2><div class="fields"><button class="btn light" :aria-busy="opening === 'student'" @click="tryAs('student')">Try it as a student</button><button class="btn ghost" :aria-busy="opening === 'company'" @click="tryAs('company')">Try it as a company</button><button class="btn ghost" :aria-busy="opening === 'admin'" @click="tryAs('admin')">Try it as the placement office</button></div></div>`,
};

const Login = {
  components: { DemoSide },
  setup() {
    const form = reactive({ email: '', password: '' }), error = ref('');
    const go = async () => { error.value = ''; try { signIn(await api('POST', '/auth/login', form)); router.push(HOME[me.role]); } catch (e) { error.value = e.message; } };
    return { form, error, go };
  },
  template: `<div class="wrap signin"><div class="card"><h1>Sign in</h1><p v-if="error" class="oops" role="alert">{{ error }}</p>
    <form class="fields" @submit.prevent="go"><div><label for="email">Email</label><input id="email" type="email" v-model="form.email" autocomplete="email" required></div><div><label for="pw">Password</label><input id="pw" type="password" v-model="form.password" autocomplete="current-password" required></div><button class="btn">Sign in</button></form>
    <p class="soft">No account yet? <router-link to="/register">Make one</router-link></p></div><DemoSide /></div>`,
};

const StudentFields = { props: ['form'], template: `
  <div><label for="name">Name</label><input id="name" v-model="form.name" autocomplete="name" required></div>
  <div class="two"><div><label for="branch">Branch</label><input id="branch" v-model="form.branch" list="branches" required><datalist id="branches"><option v-for="b in ['CSE','Data Science','ECE','IT','EEE','Mechanical','Civil']" :value="b"></option></datalist></div><div><label for="cg">CGPA</label><input id="cg" type="number" step="0.01" min="0" max="10" v-model="form.cgpa" required></div></div>
  <div class="two"><div><label for="yr">Graduation year</label><input id="yr" type="number" v-model="form.year_of_graduation" required></div><div><label for="cv">Resume link</label><input id="cv" type="url" v-model="form.resume_link" placeholder="https://"></div></div>` };
const CompanyFields = { props: ['form'], template: `
  <div><label for="cname">Company name</label><input id="cname" v-model="form.company_name" autocomplete="organization" required></div>
  <div><label for="hr">HR contact</label><input id="hr" v-model="form.hr_contact" placeholder="Email or phone" required></div>
  <div><label for="site">Website</label><input id="site" type="url" v-model="form.website" placeholder="https://"></div>` };

const Register = {
  components: { DemoSide, StudentFields, CompanyFields },
  setup() {
    const form = reactive({ role: 'student', email: '', password: '', name: '', branch: '', cgpa: '', year_of_graduation: new Date().getFullYear() + 1, resume_link: '', company_name: '', hr_contact: '', website: '' });
    const error = ref(''), done = ref('');
    const go = async () => {
      error.value = '';
      try { const r = await api('POST', '/auth/register', form); if (r.access_token) { signIn(r); router.push(HOME[me.role]); } else done.value = r.msg; } catch (e) { error.value = e.message; }
    };
    return { form, error, done, go };
  },
  template: `<div class="wrap signin"><div class="card"><h1>Make an account</h1><p v-if="done"><strong>{{ done }}</strong></p><p v-if="error" class="oops" role="alert">{{ error }}</p>
    <form v-if="!done" class="fields" @submit.prevent="go"><div class="pick" role="radiogroup" aria-label="Account type"><label><input type="radio" value="student" v-model="form.role">Student</label><label><input type="radio" value="company" v-model="form.role">Company</label></div>
      <div><label for="email">Email</label><input id="email" type="email" v-model="form.email" autocomplete="email" required></div><div><label for="pw">Password</label><input id="pw" type="password" minlength="6" v-model="form.password" autocomplete="new-password" required></div>
      <StudentFields v-if="form.role === 'student'" :form="form" /><CompanyFields v-else :form="form" /><button class="btn">Make account</button></form>
    <p class="soft">Already have one? <router-link to="/login">Sign in</router-link></p></div><DemoSide /></div>`,
};

const Profile = {
  components: { StudentFields, CompanyFields },
  setup() {
    const form = ref(null);
    onMounted(() => attempt(async () => { form.value = (await api('GET', '/auth/me')).profile; }));
    const save = () => attempt(async () => { const r = await api('PUT', '/auth/me', form.value); me.name = r.name; localStorage.setItem('name', r.name); say(r.msg); });
    return { form, save, me };
  },
  template: `<div class="wrap page"><h1>Your profile</h1><form v-if="form" class="card fields" style="max-width:640px" @submit.prevent="save"><StudentFields v-if="me.role === 'student'" :form="form" /><CompanyFields v-else :form="form" /><button class="btn">Save</button></form></div>`,
};

/* Students */
const StudentDrives = {
  components: { Notice },
  setup() {
    const drives = ref(null), q = ref(''), fresh = ref(0);
    const load = () => attempt(async () => { drives.value = await api('GET', '/student/drives'); });
    onMounted(load);
    const shown = computed(() => (drives.value || []).filter(d => `${d.job_title} ${d.company_name}`.toLowerCase().includes(q.value.trim().toLowerCase())).sort((a, b) => !!a.reasons.length - !!b.reasons.length));
    const apply = d => attempt(async () => { await api('POST', `/student/drives/${d.id}/apply`); fresh.value = d.id; d.applied = true; say(`Applied to ${d.company_name}.`); });
    return { drives, q, shown, apply, fresh, open: computed(() => (drives.value || []).filter(d => !d.reasons.length && !d.applied).length) };
  },
  template: `<section class="felt" style="min-height:70vh"><div class="wrap page" v-if="drives"><div class="head"><h1>{{ open }} {{ open === 1 ? 'job' : 'jobs' }} you can apply for</h1><div style="width:min(300px,100%)"><label for="q">Search jobs</label><input id="q" type="search" v-model="q"></div></div>
    <div class="board" style="padding-top:14px"><Notice v-for="d in shown" :key="d.id" :d="d" :n="d.id">
      <span v-if="d.applied" class="stamp" :class="{ fresh: fresh === d.id }">Applied</span>
      <div v-else-if="d.reasons.length" class="why"><strong>You can't apply</strong><ul><li v-for="r in d.reasons">{{ r }}</li></ul></div>
      <button v-else class="btn" @click="apply(d)">Apply</button></Notice></div>
    <p v-if="!shown.length">{{ q ? 'No jobs match that search.' : 'No jobs are open right now.' }}</p></div></section>`,
};

const Letter = {
  props: ['a', 'company', 'job'],
  template: `<div class="letter"><h2>{{ company }}</h2><p>Dear {{ a.student_name }},</p><p>We're pleased to offer you the job of {{ job }}.</p><p><strong>Salary:</strong> {{ a.offer_salary }}<br><strong>Joining:</strong> {{ a.offer_joining }}</p><p>Please sign and return this letter to accept.</p><p>Hiring team, {{ company }}</p></div>`,
};

const StudentApplications = {
  components: { Letter },
  setup() {
    const apps = ref(null), open = ref(null), dialog = ref(null);
    onMounted(() => attempt(async () => { apps.value = await api('GET', '/student/applications'); }));
    const stops = a => {
      const got = { Applied: 1, Shortlisted: a.interview_date ? 3 : 2, Selected: 4, Rejected: 1 }[a.status], no = a.status === 'Rejected';
      return [['Applied', day(a.application_date)], ['Shortlisted', ''], ['Interview', a.interview_date ? when(a.interview_date) : ''], [no ? 'Not selected' : a.status === 'Selected' ? 'Selected' : 'Result', '']]
        .map(([label, note], i) => ({ label, note, done: i < got, pass: i < got - 1, no: no && i === 3 }));
    };
    const csv = () => attempt(async () => {
      const res = await send('GET', '/student/applications.csv'); if (!res.ok) throw new Error('The file could not be made.');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await res.blob()), download: 'applications.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    const show = async a => { open.value = a; await nextTick(); dialog.value.showModal(); };
    return { apps, stops, csv, open, dialog, show, soon: a => a.interview_link && new Date(a.interview_date) > Date.now(), print: () => window.print() };
  },
  template: `<div class="wrap page" v-if="apps"><div class="head"><h1>Your applications</h1><button v-if="apps.length" class="btn line" @click="csv">Download as CSV</button></div>
    <div class="card" v-if="apps.length"><article class="track" v-for="a in apps" :key="a.application_id"><div><h3>{{ a.job_title }}</h3><p class="soft">{{ a.company_name }}</p>
      <div class="row" style="margin-top:9px"><a v-if="soon(a)" class="btn small" :href="a.interview_link" target="_blank" rel="noopener">Join interview</a><button v-if="a.offer_salary" class="btn small" @click="show(a)">Read your offer</button></div></div>
      <ol class="stops"><li v-for="(s, i) in stops(a)" :class="{ done: s.done || s.no, pass: s.pass, no: s.no }" :style="{ '--i': i }">{{ s.label }}<small v-if="s.note">{{ s.note }}</small></li></ol></article></div>
    <p v-else class="card">You haven't applied for anything yet. <router-link to="/student/drives">See the jobs</router-link></p>
    <dialog ref="dialog" @click.self="dialog.close()"><template v-if="open"><Letter :a="open" :company="open.company_name" :job="open.job_title" /><div class="row" style="margin-top:18px"><button class="btn" @click="print">Print</button><button class="link" @click="dialog.close()">Close</button></div></template></dialog></div>`,
};

/* Companies */
const LANES = [['Applied', '--blue', 'Applied'], ['Shortlisted', '--yellow', 'Shortlisted'], ['Selected', '--green', 'Selected'], ['Rejected', '--pink', 'Turned down']];
const CompanyDrives = {
  setup() {
    const drives = ref(null);
    onMounted(() => attempt(async () => { drives.value = await api('GET', '/company/drives'); }));
    return { drives, LANES, left, total: d => Object.values(d.counts).reduce((a, b) => a + b, 0), me };
  },
  template: `<div class="wrap page" v-if="drives"><div class="head"><h1>Jobs at {{ me.name }}</h1><router-link class="btn" to="/company/new">Post a job</router-link></div>
    <article v-for="d in drives" :key="d.id" class="card drive"><div><h2><router-link :to="'/company/drives/' + d.id + '/applications'">{{ d.job_title }}</router-link></h2><p class="soft" style="margin-top:5px">{{ d.status === 'Closed' ? 'Closed' : left(d.application_deadline) }}</p></div>
      <div><template v-if="total(d)"><div class="bar num" aria-hidden="true"><template v-for="[s, c] in LANES"><span v-if="d.counts[s]" :style="{ flex: d.counts[s], background: 'var(' + c + ')' }">{{ d.counts[s] }}</span></template></div><div class="keys"><template v-for="[s, c, label] in LANES"><span v-if="d.counts[s]"><i :style="{ background: 'var(' + c + ')' }"></i>{{ d.counts[s] }} {{ label.toLowerCase() }}</span></template></div></template><p v-else class="soft">{{ d.status === 'Pending' ? 'Students will see this once the placement office approves it.' : 'Nobody has applied yet.' }}</p></div>
      <span class="tag" :class="d.status">{{ d.status === 'Approved' ? 'Open' : d.status === 'Pending' ? 'Waiting for approval' : d.status }}</span></article>
    <p v-if="!drives.length" class="card">You haven't posted any jobs yet.</p></div>`,
};

const NewDrive = {
  components: { Notice },
  setup() {
    const form = reactive({ job_title: '', job_description: '', branch_eligibility: 'CSE, Data Science', min_cgpa: 7.5, year_eligibility: new Date().getFullYear() + (new Date().getMonth() > 5 ? 1 : 0), application_deadline: localInput(new Date(Date.now() + 14 * 864e5)) });
    const reach = ref(null), error = ref('');
    let timer;
    const count = () => { clearTimeout(timer); timer = setTimeout(async () => { try { reach.value = await api('POST', '/company/reach', form); } catch { reach.value = null; } }, 180); };
    watch(() => [form.branch_eligibility, form.min_cgpa, form.year_eligibility], count, { immediate: true });
    const preview = computed(() => ({ ...form, company_name: me.name, branches: form.branch_eligibility.split(',').map(s => s.trim()).filter(Boolean), application_deadline: form.application_deadline }));
    const go = async () => { error.value = ''; try { const r = await api('POST', '/company/drives', { ...form, application_deadline: new Date(form.application_deadline).toISOString() }); say(r.msg); router.push('/company/drives'); } catch (e) { error.value = e.message; } };
    return { form, reach, preview, go, error };
  },
  template: `<div class="wrap page"><h1>Post a job</h1><div class="maker"><form class="card fields" @submit.prevent="go"><p v-if="error" class="oops" role="alert">{{ error }}</p>
      <div><label for="t">Job title</label><input id="t" v-model="form.job_title" maxlength="80" required></div><div><label for="d">What the job is</label><textarea id="d" rows="4" v-model="form.job_description" required></textarea></div>
      <div><label for="b">Branches, separated by commas, or Any</label><input id="b" v-model="form.branch_eligibility" required></div>
      <div class="two"><div><label for="c">Lowest CGPA</label><input id="c" type="number" min="0" max="10" step="0.1" v-model.number="form.min_cgpa" required></div><div><label for="y">Graduation year</label><input id="y" type="number" v-model.number="form.year_eligibility" required></div></div>
      <div><label for="dl">Deadline</label><input id="dl" type="datetime-local" v-model="form.application_deadline" required></div><button class="btn">Send for approval</button></form>
    <div class="felt"><Notice :d="preview" :n="0" /><p class="reach" aria-live="polite">{{ reach ? reach.eligible + ' of ' + reach.total + ' students could apply' : '' }}</p></div></div></div>`,
};

/* Remember where cards are, let Vue move them, then slide each from its old place. */
async function slide(change) {
  const spots = new Map([...document.querySelectorAll('[data-card]')].map(e => [e.dataset.card, e.getBoundingClientRect()]));
  change(); await nextTick();
  if (calm) return;
  document.querySelectorAll('[data-card]').forEach(e => {
    const a = spots.get(e.dataset.card), b = e.getBoundingClientRect();
    if (!a || (Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1)) return;
    e.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) rotate(-3deg)`, zIndex: 5 }, { transform: 'none', zIndex: 5 }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.15)' });
  });
}

const HiringBoard = {
  components: { Letter },
  setup() {
    const route = useRoute(), drive = ref(null), apps = ref([]), over = ref(''), held = ref(null), open = ref(null), mode = ref(''), dialog = ref(null), error = ref('');
    const form = reactive({ interview_date: '', interview_link: '', salary: '', joining_date: '' });
    onMounted(() => attempt(async () => { const r = await api('GET', `/company/drives/${route.params.id}/applications`); drive.value = r.drive; apps.value = r.applications; }));
    const move = async (a, status) => {
      if (!a || a.status === status) return;
      const before = a.status; await slide(() => { a.status = status; });
      try { Object.assign(a, await api('PUT', `/company/applications/${a.application_id}/status`, { status })); } catch (e) { slide(() => { a.status = before; }); say(e.message); }
    };
    const drop = lane => { move(held.value, lane); held.value = null; over.value = ''; };
    const show = async (a, m) => {
      const next = new Date(Date.now() + 2 * 864e5); next.setHours(11, 0, 0, 0);
      open.value = a; mode.value = m; error.value = '';
      Object.assign(form, { interview_date: localInput(a.interview_date ? new Date(a.interview_date) : next), interview_link: a.interview_link || '', salary: a.offer_salary || '', joining_date: a.offer_joining || '' });
      await nextTick(); dialog.value.showModal();
    };
    const save = async () => {
      const a = open.value, url = `/company/applications/${a.application_id}`; error.value = '';
      try {
        if (mode.value === 'interview') { Object.assign(a, await api('PUT', `${url}/interview`, { interview_date: new Date(form.interview_date).toISOString(), interview_link: form.interview_link })); dialog.value.close(); say(`Interview booked with ${a.student_name}.`); }
        else { Object.assign(a, await api('POST', `${url}/offer`, form)); mode.value = 'letter'; }
      } catch (e) { error.value = e.message; }
    };
    const lane = s => apps.value.filter(a => a.status === s).sort((x, y) => y.cgpa - x.cgpa);
    return { drive, apps, LANES, lane, move, drop, over, held, open, mode, dialog, show, save, form, error, when, print: () => window.print() };
  },
  template: `<div class="wrap page" v-if="drive"><div><router-link to="/company/drives">All jobs</router-link><h1 style="margin-top:9px">{{ drive.job_title }}</h1><p class="soft" style="margin-top:8px">{{ apps.length ? 'Drag a student to the next stage, or use the buttons on their card.' : 'Nobody has applied yet.' }}</p></div>
    <div class="lanes"><section v-for="[s, c, label] in LANES" :key="s" class="lane felt" :class="{ over: over === s }" @dragover.prevent="over = s" @dragleave.self="over = ''" @drop.prevent="drop(s)"><h2>{{ label }}<span class="num">{{ lane(s).length }}</span></h2>
      <div class="stack"><article v-for="a in lane(s)" :key="a.application_id" :data-card="a.application_id" class="person" :class="{ lift: held === a }" :style="{ '--paper': 'var(' + c + ')' }" draggable="true" @dragstart="$event.dataTransfer.setData('text', a.student_name); held = a" @dragend="held = null; over = ''"><span class="pin"></span>
        <h3>{{ a.student_name }}</h3><p>{{ a.branch }}, <span class="num">{{ a.cgpa }}</span></p><p class="when" v-if="a.interview_date && s === 'Shortlisted'">{{ when(a.interview_date) }}</p><p class="when" v-if="a.offer_salary">Offered {{ a.offer_salary }}</p>
        <div class="acts"><button v-if="s === 'Applied'" class="link" @click="move(a, 'Shortlisted')">Shortlist</button><button v-if="s === 'Shortlisted'" class="link" @click="show(a, 'interview')">{{ a.interview_date ? 'Change interview' : 'Book interview' }}</button><button v-if="s === 'Shortlisted'" class="link" @click="move(a, 'Selected')">Select</button><button v-if="s === 'Selected'" class="link" @click="show(a, a.offer_salary ? 'letter' : 'offer')">{{ a.offer_salary ? 'See offer' : 'Write offer' }}</button><button v-if="s === 'Applied' || s === 'Shortlisted'" class="link" @click="move(a, 'Rejected')">Turn down</button><button v-if="s === 'Rejected'" class="link" @click="move(a, 'Applied')">Reconsider</button><a v-if="a.resume_link" class="link" :href="a.resume_link" target="_blank" rel="noopener">Resume</a></div></article></div></section></div>
    <dialog ref="dialog" @click.self="dialog.close()"><template v-if="open"><form v-if="mode !== 'letter'" class="fields" @submit.prevent="save"><h2>{{ mode === 'interview' ? 'Interview with' : 'Offer for' }} {{ open.student_name }}</h2><p v-if="error" class="oops" role="alert">{{ error }}</p>
        <template v-if="mode === 'interview'"><div><label for="iw">When</label><input id="iw" type="datetime-local" v-model="form.interview_date" required></div><div><label for="il">Meeting link</label><input id="il" type="url" v-model="form.interview_link" placeholder="https://"></div></template>
        <template v-else><div><label for="os">Salary</label><input id="os" v-model="form.salary" placeholder="₹12 lakh a year" required></div><div><label for="oj">Joining date</label><input id="oj" v-model="form.joining_date" placeholder="1 July 2027" required></div></template>
        <div class="row"><button class="btn">{{ mode === 'interview' ? 'Book it' : 'Send offer' }}</button><button type="button" class="link" @click="dialog.close()">Cancel</button></div></form>
      <template v-else><Letter :a="open" :company="drive.company_name" :job="drive.job_title" /><div class="row" style="margin-top:18px"><button class="btn" @click="print">Print</button><button class="link" @click="mode = 'offer'">Change</button><button class="link" @click="dialog.close()">Close</button></div></template></template></dialog></div>`,
};

/* Placement office */
const Admin = {
  setup() {
    const stats = ref(null), companies = ref([]), students = ref([]), drives = ref([]), tab = ref('students'), q = ref('');
    const load = () => attempt(async () => { [stats.value, companies.value, students.value, drives.value] = await Promise.all(['dashboard', 'companies', 'students', 'drives'].map(x => api('GET', `/admin/${x}`))); });
    onMounted(load);
    const queue = computed(() => [...companies.value.filter(c => c.approval_status === 'Pending').map(c => ({ kind: 'companies', id: c.id, title: c.company_name, about: 'New company', more: c.website.replace(/^https?:\/\//, "") })),
      ...drives.value.filter(d => d.status === 'Pending').map(d => ({ kind: 'drives', id: d.id, title: d.job_title, about: d.company_name, more: `${d.min_cgpa} CGPA, ${d.branches.join(', ')}` }))]);
    const set = (kind, id, status) => attempt(async () => { await api('PUT', `/admin/${kind}/${id}/status`, { status }); await load(); });
    const active = u => attempt(async () => { await api('PUT', `/admin/users/${u.user_id}/active`, { active: !u.active }); await load(); });
    const find = (list, keys) => list.filter(x => keys.some(k => String(x[k]).toLowerCase().includes(q.value.trim().toLowerCase())));
    const steps = computed(() => stats.value && [['total_students', 'students'], ['applied_students', 'applied somewhere'], ['shortlisted_students', 'were shortlisted'], ['selected_students', 'have been placed']].map(([k, label]) => ({ n: stats.value[k], label, v: stats.value[k] / (stats.value.total_students || 1) * 100 })));
    return { stats, steps, queue, set, active, tab, q, paper, day, students: computed(() => find(students.value, ['name', 'branch'])), companies: computed(() => find(companies.value, ['company_name', 'hr_contact'])), drives: computed(() => find(drives.value, ['job_title', 'company_name'])) };
  },
  template: `<div class="wrap page" v-if="stats"><h1>{{ stats.selected_students }} of {{ stats.total_students }} students placed so far</h1>
    <section v-if="queue.length"><h2 style="margin-bottom:14px">Waiting for your decision</h2><TransitionGroup name="list" tag="div" class="queue felt"><article class="slot" v-for="(x, i) in queue" :key="x.kind + x.id"><span class="pin"></span><div class="note" :style="paper(x.kind === 'drives' ? 0 : 1, i)"><span class="who">{{ x.about }}</span><h3>{{ x.title }}</h3><p style="overflow-wrap:anywhere">{{ x.more }}</p><div class="row" style="margin-top:auto;padding-top:8px"><button class="btn small" style="width:auto;margin:0" @click="set(x.kind, x.id, 'Approved')">Approve</button><button class="link" @click="set(x.kind, x.id, x.kind === 'drives' ? 'Rejected' : 'Blacklisted')">Reject</button></div></div></article></TransitionGroup></section>
    <section class="split"><div class="card"><h2 style="margin-bottom:18px">How far students have got</h2><div class="funnel"><div v-for="(s, i) in steps" :style="{ '--v': s.v, '--i': i }"><b class="num">{{ s.n }}</b>{{ s.label }}</div></div></div>
      <div class="card"><h2 style="margin-bottom:18px">Placed in each branch</h2><table><tbody><tr v-for="b in stats.branches"><td>{{ b.name }}</td><td class="num"><strong>{{ b.placed }}</strong> of {{ b.students }}</td></tr></tbody></table></div></section>
    <section class="card"><div class="head" style="margin-bottom:20px"><div class="tabs" role="tablist"><button v-for="t in ['students', 'companies', 'drives']" role="tab" :aria-selected="tab === t" @click="tab = t">{{ { students: 'Students', companies: 'Companies', drives: 'Jobs' }[t] }}</button></div><input type="search" aria-label="Search this list" placeholder="Search" v-model="q" style="width:min(260px,100%)"></div>
      <div class="scroll"><table v-if="tab === 'students'"><thead><tr><th>Name</th><th>Branch</th><th>CGPA</th><th>Applied to</th><th>Placed at</th><th>Account</th></tr></thead><tbody><tr v-for="s in students" :key="s.id"><td><strong>{{ s.name }}</strong></td><td>{{ s.branch }}</td><td class="num">{{ s.cgpa }}</td><td class="num">{{ s.applications }}</td><td>{{ s.placed || '' }}</td><td><button class="link" @click="active(s)">{{ s.active ? 'Turn off' : 'Turn on' }}</button></td></tr></tbody></table>
      <table v-else-if="tab === 'companies'"><thead><tr><th>Company</th><th>HR contact</th><th>Jobs</th><th>Status</th></tr></thead><tbody><tr v-for="c in companies" :key="c.id"><td><strong>{{ c.company_name }}</strong></td><td>{{ c.hr_contact }}</td><td class="num">{{ c.drives }}</td><td><select :value="c.approval_status" :aria-label="'Status of ' + c.company_name" @change="set('companies', c.id, $event.target.value)"><option>Approved</option><option>Pending</option><option value="Blacklisted">Blocked</option></select></td></tr></tbody></table>
      <table v-else><thead><tr><th>Job</th><th>Company</th><th>Applicants</th><th>Deadline</th><th>Status</th></tr></thead><tbody><tr v-for="d in drives" :key="d.id"><td><strong>{{ d.job_title }}</strong></td><td>{{ d.company_name }}</td><td class="num">{{ d.applicants }}</td><td>{{ day(d.application_deadline) }}</td><td><select :value="d.status" :aria-label="'Status of ' + d.job_title" @change="set('drives', d.id, $event.target.value)"><option>Approved</option><option>Pending</option><option>Closed</option><option>Rejected</option></select></td></tr></tbody></table></div></section></div>`,
};

const router = createRouter({
  history: createWebHistory(), scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', component: Home }, { path: '/login', component: Login }, { path: '/register', component: Register }, { path: '/profile', component: Profile, meta: { role: 'any' } },
    { path: '/student/drives', alias: '/student/dashboard', component: StudentDrives, meta: { role: 'student' } }, { path: '/student/applications', component: StudentApplications, meta: { role: 'student' } },
    { path: '/company/drives', alias: '/company/dashboard', component: CompanyDrives, meta: { role: 'company' } }, { path: '/company/new', component: NewDrive, meta: { role: 'company' } }, { path: '/company/drives/:id/applications', component: HiringBoard, meta: { role: 'company' } },
    { path: '/admin/dashboard', component: Admin, meta: { role: 'admin' } }, { path: '/:rest(.*)*', redirect: '/' },
  ],
});
router.beforeEach(to => {
  if (to.meta.role && !me.token) return '/login';
  if (to.meta.role && to.meta.role !== 'any' && to.meta.role !== me.role) return HOME[me.role] || '/login';
});

const app = createApp({
  setup() {
    const links = computed(() => ({ student: [['/student/drives', 'Jobs'], ['/student/applications', 'Your applications'], ['/profile', 'Profile']], company: [['/company/drives', 'Your jobs'], ['/profile', 'Profile']], admin: [['/admin/dashboard', 'Overview']] }[me.role] || []));
    const out = () => { signOut(); router.push('/'); };
    const reset = () => attempt(async () => { const r = await api('POST', '/auth/demo-reset'); signOut(); await router.push('/'); say(r.msg); });
    return { me, links, out, reset, toast, sandbox: document.body.dataset.sandbox };
  },
  template: `<header class="top"><div class="wrap"><router-link class="brand" to="/"><img src="/static/favicon.svg" alt="">Placement Portal</router-link><nav aria-label="Main">
      <template v-if="me.token"><router-link v-for="[to, label] in links" :to="to">{{ label }}</router-link><button @click="out">Sign out</button></template><template v-else><router-link to="/login">Sign in</router-link><router-link to="/register">Make an account</router-link></template></nav></div></header>
    <main><router-view :key="$route.path" /></main>
    <footer><div class="wrap"><span>Built by <a href="https://gaurav-agnihotri.vercel.app">Gaurav Agnihotri</a> with Flask and Vue. <a href="https://github.com/agnihotrigaurav22/Placement-Portal-App">Source code</a></span><span v-if="sandbox">You're using a private copy of made-up data. <button class="link" @click="reset">Start it again</button></span></div></footer>
    <Transition name="toast"><div v-if="toast" class="toast" role="status">{{ toast }}</div></Transition>`,
});
app.use(router).mount('#app');
