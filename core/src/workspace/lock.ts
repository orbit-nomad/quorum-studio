import type { LockHolder, LockState } from '../protocol/index.ts';
import { ApiError } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';

interface Waiter {
  holder: LockHolder;
  resolve: (release: () => void) => void;
  reject: (error: unknown) => void;
  cleanup: () => void;
}

export class WorkspaceLocks {
  #repo: Repo;
  #held = new Map<string,{ holder: LockHolder; acquiredAt: number; depth: number }>();
  #waiters = new Map<string, Waiter[]>();

  constructor(repo: Repo) { this.#repo = repo; }

  state(workspaceId: string): LockState {
    const entry = this.#held.get(workspaceId);
    const waiters = this.#waiters.get(workspaceId)?.length ?? 0;
    return entry ? { held:true,holder:entry.holder,acquiredAt:entry.acquiredAt,waiters } : { held:false,waiters };
  }

  acquire(workspaceId: string, holder: LockHolder, options: { wait?: boolean; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<() => void> {
    if (options.signal?.aborted) return Promise.reject(options.signal.reason);
    const entry = this.#held.get(workspaceId);
    if (!entry || entry.holder.id === holder.id && entry.holder.kind === holder.kind) return Promise.resolve(this.#claim(workspaceId,holder));
    if (!options.wait) return Promise.reject(this.#conflict(workspaceId));
    return new Promise((resolve,reject) => {
      const queue = this.#waiters.get(workspaceId) ?? [];
      this.#waiters.set(workspaceId,queue);
      const remove = (error: unknown) => {
        const index = queue.indexOf(waiter);
        if (index < 0) return;
        queue.splice(index,1);
        if (!queue.length) this.#waiters.delete(workspaceId);
        waiter.cleanup();
        reject(error);
      };
      const abort = () => remove(options.signal?.reason);
      const timer = options.timeoutMs === undefined ? undefined : setTimeout(() => remove(this.#conflict(workspaceId)),options.timeoutMs);
      const waiter: Waiter = { holder,resolve,reject,cleanup:() => { clearTimeout(timer); options.signal?.removeEventListener('abort',abort); } };
      queue.push(waiter);
      options.signal?.addEventListener('abort',abort,{ once:true });
    });
  }

  #conflict(workspaceId: string) { return new ApiError(423,'lock_held','Workspace has an active writer',{ lock:JSON.parse(JSON.stringify(this.state(workspaceId))) }); }

  #claim(workspaceId: string, holder: LockHolder): () => void {
    let entry = this.#held.get(workspaceId);
    if (entry) entry.depth++;
    else {
      entry = { holder,acquiredAt:Date.now(),depth:1 };
      this.#repo.run('INSERT INTO locks VALUES(?,?,?,?,?,?,?)',workspaceId,holder.kind,holder.id,holder.taskId ?? null,holder.nodeId ?? null,holder.agentId ?? null,entry.acquiredAt);
      this.#held.set(workspaceId,entry);
    }
    const acquired = entry;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--acquired.depth) return;
      this.#repo.run('DELETE FROM locks WHERE workspace_id=?',workspaceId);
      this.#held.delete(workspaceId);
      const queue = this.#waiters.get(workspaceId);
      while (queue?.length) {
        const waiter = queue.shift()!;
        waiter.cleanup();
        try { waiter.resolve(this.#claim(workspaceId,waiter.holder)); break; }
        catch (error) { waiter.reject(error); }
      }
      if (!queue?.length) this.#waiters.delete(workspaceId);
    };
  }
}
