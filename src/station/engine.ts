import {
  assigned,
  DEFAULT_INTERVAL_MS,
  Device,
  HttpError,
  Item,
  Job,
  payload,
  pinError,
  plan,
  Remote,
  Saved,
  Session,
} from './contract';

// React Native exposes a monotonic clock even though this project excludes DOM types.
declare const performance: { now(): number };
const stationId = 'receiving-01';
const owner = (s: Session) =>
  JSON.stringify([s.user.organizationId, s.user.id]);
const valid = (s: Session) =>
  Boolean(
    s.accessToken &&
      s.user?.organizationId &&
      s.user.id &&
      s.user.role === 'STATIONED_PHONE',
  );
const http = (e: unknown) => (e instanceof HttpError ? e.status : 0);
const available = (j: Job) => !j.hold && !j.receipt;
const retryDelay = (errors: number) =>
  Math.min(60000, 2000 * 2 ** Math.min(errors, 5));

/** The camera and uploader can run independently. Neither can run twice in parallel. */
export class Station {
  state: Saved = { jobs: [] };
  ready = false;
  visible = false;
  camera = false;
  pairing = false;
  taking = false;
  sending = false;
  receiving = false;
  error = '';
  fault = '';
  network = 'Waiting for connection';
  sync = '';
  capture = '';
  others: Item[] = [];
  private saved = Promise.resolve();
  private renewal?: Promise<void>;
  private pollAt = 0;
  private nextShot?: { job: Job; at: number };
  private sendAt = 0;
  private sendErrors = 0;
  private pollErrors = 0;
  private renewingAt = 0;
  private checking = false;
  private registering?: Job;
  constructor(
    private device: Device,
    private api: Remote,
    private notify: () => void,
    private now = () => performance.now(),
  ) {}
  get session() {
    return this.state.locked ? undefined : this.state.session;
  }
  get active() {
    return this.state.jobs.find(
      j =>
        available(j) &&
        j.times.length < j.photos.length &&
        j !== this.registering,
    );
  }
  get pending() {
    return this.state.jobs.filter(j => !j.receipt);
  }
  get canLeave() {
    return (
      !this.pending.length &&
      !this.taking &&
      !this.sending &&
      !this.receiving &&
      !this.pairing &&
      !this.renewal &&
      !this.fault
    );
  }
  private stop() {
    this.fault =
      'Local storage unavailable. Free space and retry. Keep this app installed to preserve saved photos.';
    this.notify();
  }
  private save() {
    // Snapshot immediately. The promise chain prevents older writes overtaking newer ones.
    const json = JSON.stringify(this.state);
    const write = this.saved.then(async () => {
      if (this.fault) throw new Error('Storage paused');
      await this.device.write(json);
    });
    this.saved = write.catch(() => this.stop());
    return write;
  }
  async start() {
    if (
      this.checking ||
      this.taking ||
      this.sending ||
      this.receiving ||
      this.pairing ||
      this.renewal
    )
      return;
    this.checking = true;
    this.ready = false;
    this.fault = '';
    this.notify();
    try {
      await this.saved;
      const raw = await this.device.read();
      const s: Saved = raw === null ? { jobs: [] } : JSON.parse(raw);
      if (
        !Array.isArray(s.jobs) ||
        (s.jobs.length && !s.session) ||
        (s.session && !valid(s.session))
      )
        throw new Error('Invalid station');
      for (const job of s.jobs) {
        // Snapshots from the original 5x5 client have no timing array.
        job.intervalsMs ??= job.photos.map(() => DEFAULT_INTERVAL_MS);
        if (
          !job.photos.length ||
          job.intervalsMs.length !== job.photos.length ||
          job.intervalsMs.some(ms => !Number.isFinite(ms) || ms <= 0)
        )
          throw new Error('Invalid photo schedule');
        if (job.receipt) {
          await this.device.purge(job.attempt);
          continue;
        }
        // The native insert may have committed just before the app was stopped.
        const times = await this.device.times(job.attempt);
        if (
          times.length < job.times.length ||
          times.length > job.photos.length ||
          times.length < job.keys.length
        )
          throw new Error('Missing photo');
        job.times = times;
      }
      // Preserve any queued evidence from a different installation, but never
      // activate its camera or send its submissions under Receiving 01.
      if (s.session && s.session.user.id !== stationId) {
        s.locked = true;
        this.error =
          'This phone has another station saved. Contact your administrator.';
      }
      this.state = s;
      this.ready = true;
      this.capture = '';
      this.sync = '';
      this.network = 'Checking connection';
      this.pollAt = 0;
      this.sendAt = 0;
      const job = this.active;
      this.nextShot = job?.times.length
        ? { job, at: this.now() + job.intervalsMs[job.times.length] }
        : undefined;
    } catch {
      this.stop();
    } finally {
      this.checking = false;
      this.notify();
    }
  }
  foreground(visible: boolean) {
    if (visible !== this.visible) {
      this.visible = visible;
      this.camera = false;
      if (visible) {
        this.pollAt = 0;
        this.sendAt = 0;
      }
      this.notify();
    }
  }
  async pair(pin: string) {
    if (
      this.pairing ||
      this.session ||
      this.fault ||
      !this.ready ||
      this.receiving ||
      this.sending ||
      this.taking ||
      this.renewal
    )
      return;
    this.error = pinError(pin);
    if (this.error) {
      this.notify();
      return;
    }
    this.pairing = true;
    this.notify();
    try {
      const next = { ...(await this.api.pair(pin)), pin };
      if (valid(next) && next.user.id !== stationId) {
        this.error = 'Use the pairing code for Receiving 01.';
        return;
      }
      if (
        !valid(next) ||
        (this.state.session && owner(next) !== owner(this.state.session))
      ) {
        this.error = 'Use the code for the original station.';
        return;
      }
      this.state.session = next;
      this.state.locked = false;
      await this.save();
      this.pollAt = 0;
      this.sendAt = 0;
      this.network = 'Checking connection';
    } catch (e) {
      this.error = [400, 401, 403].includes(http(e))
        ? 'Incorrect pairing code. Try again.'
        : 'Cannot reach the station service. Check the connection and retry.';
    } finally {
      this.pairing = false;
      this.notify();
    }
  }
  async signOut() {
    if (!this.canLeave || !this.session) return;
    this.pairing = true;
    this.state = { jobs: [] };
    this.others = [];
    this.sync = '';
    this.capture = '';
    this.error = '';
    try {
      await this.save();
    } catch {
      this.stop();
    } finally {
      this.pairing = false;
      this.notify();
    }
  }
  // This prototype can renew the fixed demo PIN in the Android Keystore-protected snapshot.
  private async renew(s: Session) {
    if (this.session !== s) return;
    if (this.renewal) return this.renewal;
    if (this.now() < this.renewingAt) return;
    this.renewingAt = this.now() + 10000;
    this.renewal = (async () => {
      try {
        const next = { ...(await this.api.pair(s.pin)), pin: s.pin };
        if (!valid(next) || owner(s) !== owner(next)) throw new HttpError(403);
        this.state.session = next;
        this.pollAt = 0;
        this.sendAt = 0;
      } catch (e) {
        if (![400, 401, 403].includes(http(e))) return;
        this.state.locked = true;
        this.error = 'Pair this same station again. Your queue is safe.';
      }
      await this.save();
    })()
      .catch(() => this.stop())
      .finally(() => {
        this.renewal = undefined;
        this.notify();
      });
    return this.renewal;
  }
  private get running() {
    return (
      this.ready &&
      this.visible &&
      !this.fault &&
      !this.pairing &&
      !!this.session
    );
  }
  refresh() {
    this.pollAt = 0;
    this.sendAt = 0;
    return this.tick();
  }
  async tick() {
    if (!this.running) return;
    const now = this.now();
    const work = [];
    const active = this.active;
    if (
      this.camera &&
      !this.taking &&
      active &&
      (this.nextShot?.job !== active || now >= this.nextShot.at)
    )
      work.push(this.take(active));
    if (!this.renewal && !this.receiving && now >= this.pollAt)
      work.push(this.poll());
    const full = this.state.jobs.find(
      j => available(j) && j.times.length === j.photos.length,
    );
    if (!this.renewal && full && !this.sending && now >= this.sendAt)
      work.push(this.deliver(full));
    await Promise.all(work);
  }
  private async poll() {
    const s = this.session;
    if (!s) return;
    this.receiving = true;
    this.notify();
    try {
      const { items } = await this.api.list(s.accessToken);
      if (
        !Array.isArray(items) ||
        items.some(t => !t?.id || typeof t.status !== 'string')
      )
        throw new Error('Invalid list');
      if (this.session !== s) return;
      const live = items.filter(assigned);
      let changed = false;
      for (const j of this.pending) {
        // A lost POST response must be replayed even if the task already moved to review.
        if (!j.posting && !j.hold && !live.some(t => t.id === j.task.id)) {
          j.hold = 'Assignment removed or closed';
          changed = true;
        }
      }
      if (changed) await this.save();
      const skipped: Item[] = [];
      for (const task of live) {
        if (!this.running || this.session !== s) return;
        if (this.state.jobs.some(j => j.task.id === task.id)) continue;
        // A manager can change the form without changing the assignment ID.
        // Only a durable job pins its version and capture schedule.
        let d;
        try {
          d = await this.api.detail(s.accessToken, task.id);
        } catch (e) {
          if ([403, 404].includes(http(e))) continue;
          throw e;
        }
        const spec = plan(d);
        if (!spec || d.id !== task.id) {
          skipped.push(task);
          continue;
        }
        const attempt = await this.device.uuid();
        if (this.session !== s || this.fault) return;
        const job: Job = { task, ...spec, attempt, times: [], keys: [] };
        this.registering = job;
        this.state.jobs.push(job);
        // Never expose a job to the camera until its attempt ID is durable.
        try {
          await this.save();
        } finally {
          this.registering = undefined;
        }
        this.notify();
      }
      this.others = skipped;
      this.network = 'Connected';
      this.pollErrors = 0;
      this.pollAt = this.now() + 15000;
    } catch (e) {
      this.network = 'Offline or API unavailable';
      this.pollAt = this.now() + retryDelay(this.pollErrors++);
      if (http(e) === 401) await this.renew(s);
    } finally {
      this.receiving = false;
      this.notify();
    }
  }
  private async take(job: Job) {
    this.taking = true;
    const start = this.now();
    try {
      const timestamp = await this.device.take(job.attempt, job.times.length);
      job.times.push(timestamp);
      // The first photo starts when the camera is ready. Each later slot
      // specifies its own gap from the previous capture.
      const nextSlot = job.times.length;
      this.nextShot =
        nextSlot < job.photos.length
          ? {
              job,
              at: Math.max(start + job.intervalsMs[nextSlot], this.now() + 100),
            }
          : undefined;
      this.capture = '';
      await this.save();
    } catch (e) {
      if ((e as { code?: string })?.code === 'STORE') this.stop();
      else {
        this.capture = 'Waiting for camera • retrying';
        this.nextShot = { job, at: this.now() + 1500 };
      }
    } finally {
      this.taking = false;
      this.notify();
    }
  }
  private async deliver(job: Job) {
    const s = this.session;
    if (!s) return;
    this.sending = true;
    this.notify();
    try {
      const token = s.accessToken;
      if (!job.posting) {
        const current = await this.api.detail(token, job.task.id);
        const spec = plan(current);
        if (
          current.id !== job.task.id ||
          spec?.version !== job.version ||
          JSON.stringify(spec.photos) !== JSON.stringify(job.photos) ||
          JSON.stringify(spec.intervalsMs) !==
            JSON.stringify(job.intervalsMs) ||
          JSON.stringify(spec.dates) !== JSON.stringify(job.dates)
        )
          throw new HttpError(409);
      }
      while (job.keys.length < job.photos.length) {
        if (!this.running || this.session !== s || job.hold) return;
        const { objectKey, uploadUrl } = await this.api.presign(
          token,
          job.task.id,
        );
        const prefix =
          'orgs/' +
          s.user.organizationId +
          '/tasks/' +
          job.task.id.toLowerCase() +
          '/';
        if (
          !objectKey?.startsWith(prefix) ||
          !uploadUrl?.startsWith('https://') ||
          job.keys.includes(objectKey)
        )
          throw new Error('Invalid upload');
        if (!this.running || this.session !== s || job.hold) return;
        await this.device.put(job.attempt, job.keys.length, uploadUrl);
        job.keys.push(objectKey);
        await this.save();
        this.notify();
      }
      if (!this.running || this.session !== s || job.hold) return;
      const body = payload(job);
      job.posting = true;
      await this.save();
      const r = await this.api.submit(token, body);
      if (
        !r?.submissionId ||
        r.clientAttemptId !== body.clientAttemptId ||
        r.taskId !== body.taskId ||
        r.templateVersionId !== body.templateVersionId ||
        !['IN_REVIEW', 'COMPLETE', 'IN_PROGRESS'].includes(r.taskStatus)
      )
        throw new Error('Unconfirmed receipt');
      job.receipt = r.submissionId;
      await this.save();
      await this.device.purge(job.attempt).catch(() => this.stop());
      this.sync = '';
      this.sendAt = 0;
      this.sendErrors = 0;
    } catch (e) {
      if ([400, 403, 404, 409, 422].includes(http(e))) {
        job.hold = 'Check assignment with supervisor • photos retained';
        this.sync = '';
        this.sendAt = 0;
        await this.save().catch(() => this.stop());
      } else {
        this.sync = 'Saved on phone • retrying sync';
        this.sendAt = this.now() + retryDelay(this.sendErrors++);
        if (http(e) === 401) await this.renew(s);
      }
    } finally {
      this.sending = false;
      this.notify();
    }
  }
}
