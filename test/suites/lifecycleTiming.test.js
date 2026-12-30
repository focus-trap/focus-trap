import { waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

import { createFocusTrap } from '../../index';

describe('lifecycle timing', () => {
  const baseTrapOptions = {
    tabbableOptions: { displayCheck: 'none' },
    delayInitialFocus: false,
  };

  const renderTrap = (id) => {
    const triggerEl = document.createElement('button');
    triggerEl.id = `${id}-trigger`;
    triggerEl.textContent = `${id}-trigger`;

    const trapEl = document.createElement('div');
    trapEl.id = `${id}-trap`;

    const trapButtonEl = document.createElement('button');
    trapButtonEl.id = `${id}-inside`;
    trapButtonEl.textContent = `${id}-inside`;
    trapEl.appendChild(trapButtonEl);

    document.body.appendChild(triggerEl);
    document.body.appendChild(trapEl);

    return { triggerEl, trapEl };
  };

  const createLifecycleCallbacks = (events, prefix) => ({
    onActivate: () => events.push(`${prefix}:onActivate`),
    onPostActivate: () => events.push(`${prefix}:onPostActivate`),
    onPause: () => events.push(`${prefix}:onPause`),
    onPostPause: () => events.push(`${prefix}:onPostPause`),
    onUnpause: () => events.push(`${prefix}:onUnpause`),
    onPostUnpause: () => events.push(`${prefix}:onPostUnpause`),
    onDeactivate: () => events.push(`${prefix}:onDeactivate`),
    onPostDeactivate: () => events.push(`${prefix}:onPostDeactivate`),
  });

  describe.each([
    ['activate', 'onActivate', 'onPostActivate'],
    ['deactivate', 'onDeactivate', 'onPostDeactivate'],
    ['pause', 'onPause', 'onPostPause'],
    ['unpause', 'onUnpause', 'onPostUnpause'],
  ])('%s callback overrides', (method, before, after) => {
    function verifyOverride(overridden, paired, override) {
      const events = [];
      const { triggerEl, trapEl } = renderTrap('overrides');
      const trap = createFocusTrap(trapEl, {
        ...baseTrapOptions,
        trapStack: [],
        delayReturnFocus: false,
        ...createLifecycleCallbacks(events, 'configured'),
      });
      triggerEl.focus();
      try {
        if (method !== 'activate') {
          trap.activate();
        }
        if (method === 'unpause') {
          trap.pause();
        }
        events.length = 0;
        const replacement =
          override === 'callback'
            ? jest.fn(() => events.push('replacement'))
            : override;
        expect(trap[method]({ [overridden]: replacement })).toBe(trap);
        const expected = [`configured:${paired}`];
        if (override === 'callback' || override === undefined) {
          const event =
            override === 'callback'
              ? 'replacement'
              : `configured:${overridden}`;
          if (overridden === before) {
            expected.unshift(event);
          } else {
            expected.push(event);
          }
        }
        expect(events).toEqual(expected);
        if (override === 'callback') {
          expect(replacement).toHaveBeenCalledTimes(1);
          expect(replacement).toHaveBeenCalledWith({ trap });
        }
        expect(trap.active).toBe(method !== 'deactivate');
        expect(trap.paused).toBe(method === 'pause');
        if (method === 'deactivate') {
          expect(triggerEl).toHaveFocus();
        }
      } finally {
        trap.deactivate({ returnFocus: false });
      }
    }

    it.each([false, null, undefined, 'callback'])(
      'handles a %s override of the first callback',
      (override) => verifyOverride(before, after, override)
    );

    it.each([false, null, undefined, 'callback'])(
      'handles a %s override of the second callback',
      (override) => verifyOverride(after, before, override)
    );
  });

  it.each([
    ['resolve', false],
    ['reject', false],
    ['resolve', true],
    ['reject', true],
    ['resolve', 'before cancellation'],
    ['reject', 'before cancellation'],
    ['resolve', 'newer trap before cancellation'],
  ])(
    'restores isolation after cancelled permission %s, reapplied=%s',
    async (outcome, reapplied) => {
      const first = renderTrap('isolated-first');
      const second = renderTrap('isolated-second');
      const trapStack = [];
      const firstTrap = createFocusTrap(first.trapEl, {
        ...baseTrapOptions,
        trapStack,
        isolateSubtrees: 'aria-hidden',
      });
      let settlePermission;
      const secondTrap = createFocusTrap(second.trapEl, {
        ...baseTrapOptions,
        trapStack,
        checkCanFocusTrap: () =>
          new Promise((resolve, reject) => {
            settlePermission = outcome === 'resolve' ? resolve : reject;
          }),
      });
      firstTrap.activate();
      expect(second.trapEl).toHaveAttribute('aria-hidden', 'true');
      secondTrap.activate();
      expect(second.trapEl).not.toHaveAttribute('aria-hidden');
      if (reapplied === 'before cancellation') {
        firstTrap.pause();
        firstTrap.unpause();
      }
      if (reapplied === 'newer trap before cancellation') {
        const third = renderTrap('temporary-isolated');
        const thirdTrap = createFocusTrap(third.trapEl, {
          ...baseTrapOptions,
          trapStack,
          isolateSubtrees: 'aria-hidden',
        });
        thirdTrap.activate();
        thirdTrap.deactivate({ returnFocus: false });
      }
      secondTrap.deactivate({ returnFocus: false });
      if (reapplied) {
        firstTrap.pause();
        firstTrap.unpause();
      } else {
        expect(second.trapEl).toHaveAttribute('aria-hidden', 'true');
      }
      settlePermission();
      await Promise.resolve();
      expect(firstTrap.active).toBe(true);
      expect(firstTrap.paused).toBe(false);
      expect(second.trapEl).toHaveAttribute('aria-hidden', 'true');
      firstTrap.deactivate({ returnFocus: false });
      expect(second.trapEl).not.toHaveAttribute('aria-hidden');
    }
  );

  it('does not isolate other content if paused during activation', () => {
    const { trapEl, triggerEl } = renderTrap('activation-pause');
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      isolateSubtrees: 'aria-hidden',
      onActivate: ({ trap: activatingTrap }) => activatingTrap.pause(),
    });
    trap.activate();
    expect(trap.paused).toBe(true);
    expect(triggerEl).not.toHaveAttribute('aria-hidden');
    trap.unpause();
    expect(trap.paused).toBe(false);
    expect(triggerEl).toHaveAttribute('aria-hidden', 'true');
    trap.deactivate({ returnFocus: false });
    expect(triggerEl).not.toHaveAttribute('aria-hidden');
  });

  it('does not add listeners when paused during unpause', () => {
    const { trapEl } = renderTrap('repause');
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      onUnpause: () => trap.pause(),
    });
    trap.activate();
    trap.pause();
    const addListener = jest.spyOn(document, 'addEventListener');
    trap.unpause();
    expect(trap.paused).toBe(true);
    expect(addListener).not.toHaveBeenCalled();
    addListener.mockRestore();
    trap.deactivate({ returnFocus: false });
  });

  it('does not add listeners when focus pauses the trap during unpause', () => {
    const { trapEl, triggerEl } = renderTrap('focus-repause');
    const trap = createFocusTrap(trapEl, baseTrapOptions);
    trap.activate();
    trap.pause();
    triggerEl.focus();
    trapEl.firstChild.addEventListener('focus', () => trap.pause(), {
      once: true,
    });
    const addListener = jest.spyOn(document, 'addEventListener');
    trap.unpause();
    expect(trap.paused).toBe(true);
    expect(addListener).not.toHaveBeenCalled();
    addListener.mockRestore();
    trap.deactivate({ returnFocus: false });
  });

  it.each([
    [true, 'inert'],
    ['aria-hidden', 'aria-hidden'],
  ])(
    'keeps the previous trap unisolated while another activation is pending: %s',
    async (mode, attribute) => {
      const a = renderTrap('pending-a');
      const b = renderTrap('pending-b');
      const c = renderTrap('pending-c');
      const trapStack = [];
      const first = createFocusTrap(a.trapEl, {
        ...baseTrapOptions,
        trapStack,
        isolateSubtrees: mode,
      });
      let resolveB;
      const second = createFocusTrap(b.trapEl, {
        ...baseTrapOptions,
        trapStack,
        checkCanFocusTrap: () =>
          new Promise((resolve) => {
            resolveB = resolve;
          }),
      });
      const third = createFocusTrap(c.trapEl, {
        ...baseTrapOptions,
        trapStack,
        checkCanFocusTrap: () => new Promise(() => {}),
      });
      first.activate();
      second.activate();
      third.activate();
      third.deactivate({ returnFocus: false });
      expect(b.trapEl).not.toHaveAttribute(attribute);
      resolveB();
      await Promise.resolve();
      expect(second.active).toBe(true);
      expect(b.trapEl).not.toHaveAttribute(attribute);
      second.deactivate({ returnFocus: false });
      expect(b.trapEl).toHaveAttribute(attribute);
      first.deactivate({ returnFocus: false });
    }
  );

  it('restores previous isolation after all pending activations are cancelled', () => {
    const a = renderTrap('all-pending-a');
    const b = renderTrap('all-pending-b');
    const c = renderTrap('all-pending-c');
    const trapStack = [];
    const first = createFocusTrap(a.trapEl, {
      ...baseTrapOptions,
      trapStack,
      isolateSubtrees: 'aria-hidden',
    });
    const options = {
      ...baseTrapOptions,
      trapStack,
      checkCanFocusTrap: () => new Promise(() => {}),
    };
    const second = createFocusTrap(b.trapEl, options);
    const third = createFocusTrap(c.trapEl, options);
    first.activate();
    second.activate();
    third.activate();
    second.deactivate({ returnFocus: false });
    expect(c.trapEl).not.toHaveAttribute('aria-hidden');
    third.deactivate({ returnFocus: false });
    expect(c.trapEl).toHaveAttribute('aria-hidden', 'true');
    first.deactivate({ returnFocus: false });
  });

  it('does not re-isolate an unpaused trap while another activation is pending', async () => {
    const a = renderTrap('unpaused-pending-a');
    const b = renderTrap('unpaused-pending-b');
    const c = renderTrap('unpaused-pending-c');
    const trapStack = [];
    const first = createFocusTrap(a.trapEl, {
      ...baseTrapOptions,
      trapStack,
      isolateSubtrees: true,
    });
    let resolveSecond;
    let resolveThird;
    const second = createFocusTrap(b.trapEl, {
      ...baseTrapOptions,
      trapStack,
      checkCanFocusTrap: () =>
        new Promise((resolve) => (resolveSecond = resolve)),
    });
    const third = createFocusTrap(c.trapEl, {
      ...baseTrapOptions,
      trapStack,
      checkCanFocusTrap: () =>
        new Promise((resolve) => (resolveThird = resolve)),
    });
    first.activate();
    second.activate();
    third.activate();
    resolveSecond();
    await Promise.resolve();
    expect(trapStack.at(-1)).toBe(second);
    second.deactivate({ returnFocus: false }); // unpauses first
    expect(c.trapEl).not.toHaveAttribute('inert');
    resolveThird();
    await Promise.resolve();
    expect(trapStack.at(-1)).toBe(third);
    third.deactivate({ returnFocus: false }); // unpauses first
    expect(c.trapEl).toHaveAttribute('inert');
    first.deactivate({ returnFocus: false });
    expect(c.trapEl).not.toHaveAttribute('inert');
  });

  it('preserves a newer trap isolation when a pending activation is cancelled', async () => {
    const first = renderTrap('older-isolated');
    const second = renderTrap('pending-isolated');
    const third = renderTrap('newer-isolated');
    const trapStack = [];
    const options = {
      ...baseTrapOptions,
      trapStack,
      isolateSubtrees: 'aria-hidden',
    };
    const firstTrap = createFocusTrap(first.trapEl, options);
    let resolvePermission;
    const secondTrap = createFocusTrap(second.trapEl, {
      ...options,
      checkCanFocusTrap: () =>
        new Promise((resolve) => (resolvePermission = resolve)),
    });
    const thirdTrap = createFocusTrap(third.trapEl, options);
    firstTrap.activate();
    secondTrap.activate();
    thirdTrap.activate();
    secondTrap.deactivate({ returnFocus: false });
    resolvePermission();
    await Promise.resolve();
    expect(third.trapEl).not.toHaveAttribute('aria-hidden');
    expect(first.trapEl).toHaveAttribute('aria-hidden', 'true');
    thirdTrap.deactivate({ returnFocus: false });
    firstTrap.deactivate({ returnFocus: false });
    expect(second.trapEl).not.toHaveAttribute('aria-hidden');
    expect(third.trapEl).not.toHaveAttribute('aria-hidden');
  });

  it.each([
    [true, 'inert', ''],
    ['aria-hidden', 'aria-hidden', 'true'],
  ])(
    'preserves existing isolation when containers change, mode=%s',
    (mode, attribute, value) => {
      const first = renderTrap('old-container');
      const second = renderTrap('new-container');
      const hidden = document.createElement('div');
      hidden.setAttribute(attribute, value);
      document.body.appendChild(hidden);
      const trap = createFocusTrap(first.trapEl, {
        ...baseTrapOptions,
        isolateSubtrees: mode,
      });
      trap.activate();
      trap.updateContainerElements(second.trapEl);
      expect(first.trapEl).toHaveAttribute(attribute);
      expect(second.trapEl).not.toHaveAttribute(attribute);
      trap.deactivate({ returnFocus: false });
      expect(first.trapEl).not.toHaveAttribute(attribute);
      expect(second.trapEl).not.toHaveAttribute(attribute);
      expect(hidden).toHaveAttribute(attribute);
      hidden.remove();
    }
  );

  it('does not finish activation after its focus permission resolves following deactivation', async () => {
    const { triggerEl, trapEl } = renderTrap('cancelled');
    let resolvePermission;
    const onPostActivate = jest.fn();
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      onPostActivate,
      checkCanFocusTrap: () =>
        new Promise((resolve) => (resolvePermission = resolve)),
    });
    triggerEl.focus();
    trap.activate();
    trap.deactivate({ returnFocus: false });
    resolvePermission();
    await Promise.resolve();
    expect(onPostActivate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(triggerEl);
  });

  it('ignores a superseded activation permission after reactivation', async () => {
    const { trapEl } = renderTrap('reactivated');
    let resolvePermission;
    const oldPostActivate = jest.fn();
    const newPostActivate = jest.fn();
    const trap = createFocusTrap(trapEl, baseTrapOptions);
    trap.activate({
      onPostActivate: oldPostActivate,
      checkCanFocusTrap: () =>
        new Promise((resolve) => (resolvePermission = resolve)),
    });
    trap.deactivate({ returnFocus: false });
    trap.activate({ onPostActivate: newPostActivate });
    resolvePermission();
    await Promise.resolve();
    expect(oldPostActivate).not.toHaveBeenCalled();
    expect(newPostActivate).toHaveBeenCalledTimes(1);
    trap.deactivate({ returnFocus: false });
  });

  it('does not move delayed focus into a paused trap until it resumes', async () => {
    const { trapEl, triggerEl } = renderTrap('delayed-pause');
    const onPostActivate = jest.fn();
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      delayInitialFocus: true,
      onPostActivate,
    });
    triggerEl.focus();
    trap.activate();
    trap.pause();

    await waitFor(() => expect(onPostActivate).toHaveBeenCalledTimes(1));
    expect(triggerEl).toHaveFocus();

    trap.unpause();
    await waitFor(() => expect(trapEl.firstChild).toHaveFocus());
    trap.deactivate({ returnFocus: false });
  });

  it('ignores superseded delayed focus after a quick pause and unpause', async () => {
    const { triggerEl, trapEl } = renderTrap('delayed-resume');
    const initialFocus = jest.fn(() => trapEl.firstChild);
    const isolationAtFocus = jest.fn();
    trapEl.firstChild.addEventListener('focus', () => {
      isolationAtFocus(triggerEl.getAttribute('aria-hidden'));
    });
    const onPostUnpause = jest.fn();
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      delayInitialFocus: true,
      initialFocus,
      isolateSubtrees: 'aria-hidden',
      onPostUnpause,
    });
    triggerEl.focus();
    trap.activate();
    trap.pause();
    trap.unpause();

    await waitFor(() => expect(onPostUnpause).toHaveBeenCalledTimes(1));
    expect(initialFocus).toHaveBeenCalledTimes(1);
    expect(isolationAtFocus).toHaveBeenCalledWith(null);
    expect(triggerEl).toHaveAttribute('aria-hidden', 'true');
    trap.deactivate({ returnFocus: false });
  });

  it.each([
    ['pause', true],
    ['pause', false],
    ['deactivate', true],
    ['deactivate', false],
  ])(
    'keeps focus outside when initialFocus calls %s with delayInitialFocus=%s',
    async (action, delayInitialFocus) => {
      const { triggerEl, trapEl } = renderTrap('interrupted-initial-focus');
      const onPostActivate = jest.fn();
      const trap = createFocusTrap(trapEl, {
        ...baseTrapOptions,
        delayInitialFocus,
        returnFocusOnDeactivate: false,
        initialFocus: () => {
          trap[action]();
          return trapEl.firstChild;
        },
        onPostActivate,
      });
      triggerEl.focus();
      trap.activate();
      if (action === 'pause') {
        await waitFor(() => expect(onPostActivate).toHaveBeenCalledTimes(1));
        expect(trap.paused).toBe(true);
      } else {
        await waitFor(() => expect(trap.active).toBe(false));
        expect(onPostActivate).not.toHaveBeenCalled();
      }
      expect(triggerEl).toHaveFocus();
      trap.deactivate();
    }
  );

  it('never focuses the first trap if a second activates before its timer fires', async () => {
    const first = renderTrap('first');
    const second = renderTrap('second');
    const options = {
      ...baseTrapOptions,
      delayInitialFocus: true,
      trapStack: [],
    };
    const firstTrap = createFocusTrap(first.trapEl, options);
    const secondTrap = createFocusTrap(second.trapEl, options);
    const onFirstFocus = jest.fn();
    first.trapEl.firstChild.addEventListener('focus', onFirstFocus);

    first.triggerEl.focus();
    firstTrap.activate();
    secondTrap.activate();

    await waitFor(() => expect(second.trapEl.firstChild).toHaveFocus());
    expect(firstTrap.paused).toBe(true);
    expect(onFirstFocus).not.toHaveBeenCalled();
    firstTrap.deactivate({ returnFocus: false });
    secondTrap.deactivate({ returnFocus: false });
  });

  it('does not complete activation when delayed focus deactivates the trap', async () => {
    const { trapEl } = renderTrap('focus-cancelled');
    const onPostActivate = jest.fn();
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      delayInitialFocus: true,
      onPostActivate,
    });
    trapEl.firstChild.addEventListener(
      'focus',
      () => trap.deactivate({ returnFocus: false }),
      { once: true }
    );
    trap.activate();
    await waitFor(() => expect(trap.active).toBe(false));
    expect(onPostActivate).not.toHaveBeenCalled();
  });

  it('should keep deactivation post-callbacks asynchronous by default across stacked traps', async () => {
    const events = [];
    const trapStack = [];
    const first = renderTrap('first');
    const second = renderTrap('second');

    const firstTrap = createFocusTrap(first.trapEl, {
      ...baseTrapOptions,
      trapStack,
      ...createLifecycleCallbacks(events, 'trap1'),
    });
    const secondTrap = createFocusTrap(second.trapEl, {
      ...baseTrapOptions,
      trapStack,
      ...createLifecycleCallbacks(events, 'trap2'),
    });

    first.triggerEl.focus();
    firstTrap.activate();
    await waitFor(() => expect(events).toContain('trap1:onPostActivate'));

    second.triggerEl.focus();
    secondTrap.activate();
    await waitFor(() => expect(events).toContain('trap2:onPostActivate'));

    secondTrap.deactivate();
    firstTrap.deactivate();

    await waitFor(() =>
      expect(
        events.filter((eventName) => eventName.endsWith('onPostDeactivate'))
          .length
      ).toBe(2)
    );

    expect(events).toEqual([
      'trap1:onActivate',
      'trap1:onPostActivate',
      'trap2:onActivate',
      'trap1:onPause',
      'trap1:onPostPause',
      'trap2:onPostActivate',
      'trap1:onUnpause',
      'trap1:onPostUnpause',
      'trap2:onDeactivate',
      'trap1:onDeactivate',
      'trap2:onPostDeactivate',
      'trap1:onPostDeactivate',
    ]);
  });

  it('should pair deactivation callbacks when delayReturnFocus is false', async () => {
    const events = [];
    const trapStack = [];
    const first = renderTrap('first-no-delay');
    const second = renderTrap('second-no-delay');

    const firstTrap = createFocusTrap(first.trapEl, {
      ...baseTrapOptions,
      trapStack,
      delayReturnFocus: false,
      ...createLifecycleCallbacks(events, 'trap1'),
    });
    const secondTrap = createFocusTrap(second.trapEl, {
      ...baseTrapOptions,
      trapStack,
      delayReturnFocus: false,
      ...createLifecycleCallbacks(events, 'trap2'),
    });

    first.triggerEl.focus();
    firstTrap.activate();
    await waitFor(() => expect(events).toContain('trap1:onPostActivate'));

    second.triggerEl.focus();
    secondTrap.activate();
    await waitFor(() => expect(events).toContain('trap2:onPostActivate'));

    secondTrap.deactivate();
    firstTrap.deactivate();

    await waitFor(() =>
      expect(
        events.filter((eventName) => eventName.endsWith('onPostDeactivate'))
          .length
      ).toBe(2)
    );

    expect(events).toEqual([
      'trap1:onActivate',
      'trap1:onPostActivate',
      'trap2:onActivate',
      'trap1:onPause',
      'trap1:onPostPause',
      'trap2:onPostActivate',
      'trap1:onUnpause',
      'trap1:onPostUnpause',
      'trap2:onDeactivate',
      'trap2:onPostDeactivate',
      'trap1:onDeactivate',
      'trap1:onPostDeactivate',
    ]);
  });

  it('should fire all lifecycle callbacks synchronously across stacked traps when delays are disabled', () => {
    // Verifies the fix for #1862: with delayInitialFocus=false and delayReturnFocus=false,
    //  the entire activate -> activate -> deactivate -> deactivate sequence must complete within a
    //  single microtask, with onPostActivate and onPostUnpause firing inline instead of
    //  being deferred by an unnecessary `await Promise.resolve()`.
    const events = [];
    const trapStack = [];
    const first = renderTrap('sync-first');
    const second = renderTrap('sync-second');

    const firstTrap = createFocusTrap(first.trapEl, {
      ...baseTrapOptions,
      trapStack,
      delayReturnFocus: false,
      ...createLifecycleCallbacks(events, 'trap1'),
    });
    const secondTrap = createFocusTrap(second.trapEl, {
      ...baseTrapOptions,
      trapStack,
      delayReturnFocus: false,
      ...createLifecycleCallbacks(events, 'trap2'),
    });

    first.triggerEl.focus();
    firstTrap.activate();
    secondTrap.activate();
    secondTrap.deactivate();
    firstTrap.deactivate();

    // all callbacks must have fired synchronously — no awaits needed
    expect(events).toEqual([
      'trap1:onActivate',
      'trap1:onPostActivate',
      'trap2:onActivate',
      'trap1:onPause',
      'trap1:onPostPause',
      'trap2:onPostActivate',
      'trap1:onUnpause',
      'trap1:onPostUnpause',
      'trap2:onDeactivate',
      'trap2:onPostDeactivate',
      'trap1:onDeactivate',
      'trap1:onPostDeactivate',
    ]);
  });

  it('should keep one-frame delay after checkCanReturnFocus settles by default', async () => {
    jest.useFakeTimers();
    try {
      const events = [];
      const { triggerEl, trapEl } = renderTrap('single-default-delay');
      let resolveCanReturnFocus;
      const checkCanReturnFocus = jest.fn(
        () =>
          new Promise((resolve) => {
            resolveCanReturnFocus = resolve;
          })
      );

      const trap = createFocusTrap(trapEl, {
        ...baseTrapOptions,
        checkCanReturnFocus,
        onDeactivate: () => events.push('onDeactivate'),
        onPostDeactivate: () => events.push('onPostDeactivate'),
      });

      triggerEl.focus();
      trap.activate();
      trap.deactivate();

      expect(checkCanReturnFocus).toHaveBeenCalledTimes(1);
      expect(events).toEqual(['onDeactivate']);

      resolveCanReturnFocus();
      await Promise.resolve();

      expect(events).toEqual(['onDeactivate']);

      jest.runOnlyPendingTimers();

      expect(events).toEqual(['onDeactivate', 'onPostDeactivate']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('should delay onPostDeactivate by one frame when returnFocus is false with default delayReturnFocus', () => {
    jest.useFakeTimers();
    try {
      const events = [];
      const { triggerEl, trapEl } = renderTrap('single-no-return-focus');
      const trap = createFocusTrap(trapEl, {
        ...baseTrapOptions,
        onDeactivate: () => events.push('onDeactivate'),
        onPostDeactivate: () => events.push('onPostDeactivate'),
      });

      triggerEl.focus();
      trap.activate();
      trap.deactivate({ returnFocus: false });

      expect(events).toEqual(['onDeactivate']);

      jest.runOnlyPendingTimers();

      expect(events).toEqual(['onDeactivate', 'onPostDeactivate']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('should call onPostDeactivate synchronously when returnFocus and delayReturnFocus are false', () => {
    const events = [];
    const { triggerEl, trapEl } = renderTrap('single-no-return-no-delay');
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      delayReturnFocus: false,
      onDeactivate: () => events.push('onDeactivate'),
      onPostDeactivate: () => events.push('onPostDeactivate'),
    });

    triggerEl.focus();
    trap.activate();
    trap.deactivate({ returnFocus: false });

    expect(events).toEqual(['onDeactivate', 'onPostDeactivate']);
  });

  it.each([
    { created: true, deactivated: false, isDelayed: false },
    { created: false, deactivated: true, isDelayed: true },
    { created: false, deactivated: undefined, isDelayed: false },
  ])(
    'should use delayReturnFocus=$deactivated given to deactivate() over $created given on creation',
    ({ created, deactivated, isDelayed }) => {
      jest.useFakeTimers();
      try {
        const { triggerEl, trapEl } = renderTrap('deactivate-delay-override');
        const onPostDeactivate = jest.fn();
        const trap = createFocusTrap(trapEl, {
          ...baseTrapOptions,
          delayReturnFocus: created,
          onPostDeactivate,
        });

        triggerEl.focus();
        trap.activate();
        trap.deactivate({ delayReturnFocus: deactivated });

        expect(onPostDeactivate).toHaveBeenCalledTimes(isDelayed ? 0 : 1);
        expect(document.activeElement === triggerEl).toBe(!isDelayed);

        jest.runOnlyPendingTimers();

        expect(onPostDeactivate).toHaveBeenCalledTimes(1);
        expect(triggerEl).toHaveFocus();
      } finally {
        jest.useRealTimers();
      }
    }
  );

  it('should keep focus set by onPostDeactivate after an outside click when returnFocus is false', async () => {
    const { triggerEl, trapEl } = renderTrap('outside-click');
    const textEl = document.createElement('p');
    textEl.textContent = 'outside';
    document.body.appendChild(textEl);

    const onPostDeactivate = jest.fn(() => triggerEl.focus());
    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      clickOutsideDeactivates: true,
      returnFocusOnDeactivate: false,
      onPostDeactivate,
    });

    triggerEl.focus();
    trap.activate();
    await userEvent.click(textEl);
    await waitFor(() => expect(onPostDeactivate).toHaveBeenCalledTimes(1));

    expect(triggerEl).toHaveFocus();
  });

  it('should skip one-frame delay after checkCanReturnFocus settles when delayReturnFocus is false', async () => {
    const events = [];
    const { triggerEl, trapEl } = renderTrap('single-no-delay');
    let resolveCanReturnFocus;
    const checkCanReturnFocus = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveCanReturnFocus = resolve;
        })
    );

    const trap = createFocusTrap(trapEl, {
      ...baseTrapOptions,
      delayReturnFocus: false,
      checkCanReturnFocus,
      onDeactivate: () => events.push('onDeactivate'),
      onPostDeactivate: () => events.push('onPostDeactivate'),
    });

    triggerEl.focus();
    trap.activate();
    trap.deactivate();

    expect(checkCanReturnFocus).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['onDeactivate']);

    resolveCanReturnFocus();
    await Promise.resolve();

    expect(events).toEqual(['onDeactivate', 'onPostDeactivate']);
  });

  describe.each(['onUnpause', 'initial focus'])(
    'when interrupted by %s',
    (interruptedBy) => {
      it.each([
        [
          'deactivated',
          (trap) => trap.deactivate({ returnFocus: false }),
          ['first:onUnpause', 'first:onDeactivate'],
        ],
        [
          'reactivated',
          (trap) => {
            trap.deactivate({ returnFocus: false });
            trap.activate();
          },
          [
            'first:onUnpause',
            'first:onDeactivate',
            'first:onActivate',
            'first:onPostActivate',
          ],
        ],
        [
          'paused',
          (trap) => trap.pause(),
          ['first:onUnpause', 'first:onPause', 'first:onPostPause'],
        ],
      ])(
        'should not finish unpausing a trap %s while unpausing',
        (_, interrupt, expectedEvents) => {
          const events = [];
          const trapStack = [];
          const first = renderTrap('unpause-interrupted-first');
          const second = renderTrap('unpause-interrupted-second');
          let interruptOnUnpause = false;

          const firstTrap = createFocusTrap(first.trapEl, {
            ...baseTrapOptions,
            trapStack,
            isolateSubtrees: 'aria-hidden',
            onActivate: () => events.push('first:onActivate'),
            onPostActivate: () => events.push('first:onPostActivate'),
            onPause: () => events.push('first:onPause'),
            onPostPause: () => events.push('first:onPostPause'),
            onUnpause: () => {
              events.push('first:onUnpause');
              if (interruptOnUnpause) {
                interruptOnUnpause = false;
                interrupt(firstTrap);
              }
            },
            onPostUnpause: () => events.push('first:onPostUnpause'),
            onDeactivate: () => events.push('first:onDeactivate'),
          });
          const secondTrap = createFocusTrap(second.trapEl, {
            ...baseTrapOptions,
            trapStack,
          });

          firstTrap.activate();
          secondTrap.activate();
          events.length = 0;

          // interrupt the first trap as soon as it starts unpausing, or as soon as it
          //  focuses its initial focus node on unpause
          if (interruptedBy === 'onUnpause') {
            interruptOnUnpause = true;
          } else {
            first.trapEl.firstChild.addEventListener(
              'focus',
              () => interrupt(firstTrap),
              { once: true }
            );
          }
          secondTrap.deactivate({ returnFocus: false });

          expect(events).toEqual(expectedEvents);

          firstTrap.deactivate({ returnFocus: false });
          expect(second.trapEl).not.toHaveAttribute('aria-hidden');
        }
      );
    }
  );
});
