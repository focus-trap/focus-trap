import { waitFor } from '@testing-library/dom';

import { createFocusTrap } from '../../index';

describe.each(['main document', 'iframe', 'iframe with shadow DOM'])(
  'input selection in %s',
  (context) => {
    let trap;
    let input;

    beforeEach(() => {
      let doc = document;
      if (context !== 'main document') {
        const iframe = document.createElement('iframe');
        document.body.appendChild(iframe);
        doc = iframe.contentDocument;
      }

      const container = doc.createElement('div');
      doc.body.appendChild(container);
      const inputContainer =
        context === 'iframe with shadow DOM'
          ? container.attachShadow({ mode: 'open' })
          : container;
      input = doc.createElement('input');
      input.value = 'hello';
      inputContainer.appendChild(input);

      trap = createFocusTrap(container, {
        document: doc,
        delayInitialFocus: false,
        tabbableOptions: { displayCheck: 'none', getShadowRoot: true },
      });
    });

    afterEach(() => {
      trap.deactivate({ returnFocus: false });
    });

    it.each([
      ['caret', 5, 5],
      ['selection', 1, 3],
    ])('preserves the %s of an already focused input', (_, start, end) => {
      input.focus();
      input.setSelectionRange(start, end);

      trap.activate();

      expect(input.getRootNode().activeElement).toBe(input);
      expect(input.selectionStart).toBe(start);
      expect(input.selectionEnd).toBe(end);
    });

    it('selects the text when moving focus to a different input', () => {
      trap.activate();

      expect(input.getRootNode().activeElement).toBe(input);
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(input.value.length);
    });
  }
);

describe.each(['main document', 'iframe'])(
  'removal of an already-focused input in %s',
  (context) => {
    let trap;

    afterEach(() => {
      trap?.deactivate({ returnFocus: false });
    });

    it.each([
      ['default delayed', {}],
      ['synchronous', { delayInitialFocus: false }],
    ])('restores focus with %s activation', async (_, options) => {
      let doc = document;
      if (context === 'iframe') {
        const iframe = document.createElement('iframe');
        document.body.appendChild(iframe);
        doc = iframe.contentDocument;
      }

      const container = doc.createElement('div');
      const input = doc.createElement('input');
      const remainingButton = doc.createElement('button');
      remainingButton.textContent = 'Remaining';
      container.append(input, remainingButton);
      doc.body.appendChild(container);
      input.focus();

      const onPostActivate = jest.fn();
      trap = createFocusTrap(container, {
        document: doc,
        tabbableOptions: { displayCheck: 'none' },
        onPostActivate,
        ...options,
      });
      trap.activate();
      await waitFor(() => expect(onPostActivate).toHaveBeenCalledTimes(1));
      expect(input).toHaveFocus();

      input.remove();

      await waitFor(() => expect(remainingButton).toHaveFocus());
    });
  }
);

describe('removal of the focused node', () => {
  let trap;

  afterEach(() => {
    trap?.deactivate({ returnFocus: false });
  });

  const activateTrap = (container) => {
    const trapInstance = createFocusTrap(container, {
      delayInitialFocus: false,
      tabbableOptions: { displayCheck: 'none' },
    });
    trapInstance.activate();
    return trapInstance;
  };

  it('moves focus to the previous tabbable node so the next Tab reaches the following node', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    second.focus();
    second.remove();

    // The browser would send the next Tab to `third`; focusing the node that
    // preceded the removed one makes that happen naturally.
    await waitFor(() => expect(first).toHaveFocus());
  });

  it('moves focus to the node before a removed subtree', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const wrapper = document.createElement('div');
    const middle = document.createElement('button');
    const third = document.createElement('button');
    wrapper.appendChild(middle);
    container.append(first, wrapper, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    middle.focus();
    wrapper.remove();

    await waitFor(() => expect(first).toHaveFocus());
  });

  it('skips an unusable candidate and keeps walking backward', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    third.focus();
    // The cached tab order still contains `second`, but focusing it would be a
    // no-op, so the search must continue to `first`.
    second.disabled = true;
    third.remove();

    await waitFor(() => expect(first).toHaveFocus());
  });

  it('wraps to the last tabbable node when the first node is removed', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    // Removing the initial-focus node: the next Tab would reach `second`, so
    // focus wraps to `third`.
    first.remove();

    await waitFor(() => expect(third).toHaveFocus());
  });

  it('wraps past unusable candidates at the start of tab order', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    second.focus();
    // The backward candidate `first` is unusable, so the search wraps to the
    // trap's last tabbable node.
    first.disabled = true;
    second.remove();

    await waitFor(() => expect(third).toHaveFocus());
  });

  it('continues backward past a candidate removed in the same batch', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    third.focus();
    second.remove();
    third.remove();

    await waitFor(() => expect(first).toHaveFocus());
  });

  describe('buttons added while the trap is active', () => {
    let second;
    let third;
    let added;

    beforeEach(() => {
      const container = document.createElement('div');
      const first = document.createElement('button');
      second = document.createElement('button');
      third = document.createElement('button');
      added = document.createElement('button');
      container.append(first, second, third);
      document.body.appendChild(container);
      trap = activateTrap(container);
    });

    it('returns to the preceding button when the added button is removed', async () => {
      second.after(added);
      await Promise.resolve();
      added.focus();
      expect(added).toHaveFocus();
      added.remove();
      await Promise.resolve();
      expect(second).toHaveFocus();
    });

    it('focuses the added button when the following button is removed', async () => {
      second.after(added);
      await Promise.resolve();
      third.focus();
      expect(third).toHaveFocus();
      third.remove();
      await Promise.resolve();
      expect(added).toHaveFocus();
    });

    it('includes a button inserted immediately before the focused button', async () => {
      third.focus();
      third.before(added);
      await Promise.resolve();
      expect(third).toHaveFocus();
      third.remove();
      await Promise.resolve();
      expect(added).toHaveFocus();
    });
  });

  it('allows a temporary gap in tabbable nodes while focus stays in the trap', async () => {
    const container = document.createElement('div');
    container.tabIndex = -1;
    const only = document.createElement('button');
    container.appendChild(only);
    document.body.appendChild(container);
    trap = activateTrap(container);
    container.focus();
    expect(container).toHaveFocus();

    // No fallbackFocus: scanning during the swap must not validate the trap.
    only.remove();
    await Promise.resolve();
    expect(container).toHaveFocus();
    container.appendChild(document.createElement('button'));
    await Promise.resolve();
    expect(container).toHaveFocus();
  });

  it('falls back to the fallback focus node when the only tabbable node is removed', async () => {
    const container = document.createElement('div');
    const only = document.createElement('button');
    const fallback = document.createElement('div');
    fallback.setAttribute('tabindex', '-1');
    container.append(only, fallback);
    document.body.appendChild(container);

    trap = createFocusTrap(container, {
      delayInitialFocus: false,
      fallbackFocus: fallback,
      tabbableOptions: { displayCheck: 'none' },
    });
    trap.activate();
    expect(only).toHaveFocus();

    only.remove();

    await waitFor(() => expect(fallback).toHaveFocus());
  });

  describe('multiple containers', () => {
    it('focuses the previous container when the next container has a single node', async () => {
      const c1 = document.createElement('div');
      const c2 = document.createElement('div');
      const a1 = document.createElement('button');
      const a2 = document.createElement('button');
      const b1 = document.createElement('button');
      c1.append(a1, a2);
      c2.append(b1);
      document.body.append(c1, c2);

      trap = activateTrap([c1, c2]);
      expect(a1).toHaveFocus();

      b1.focus();
      b1.remove();

      await waitFor(() => expect(a2).toHaveFocus());
    });

    it('focuses the previous container when the next container has two nodes', async () => {
      const c1 = document.createElement('div');
      const c2 = document.createElement('div');
      const a1 = document.createElement('button');
      const a2 = document.createElement('button');
      const b1 = document.createElement('button');
      const b2 = document.createElement('button');
      c1.append(a1, a2);
      c2.append(b1, b2);
      document.body.append(c1, c2);

      trap = activateTrap([c1, c2]);
      expect(a1).toHaveFocus();

      // The next Tab goes to `b2`, the remaining node of the 2nd container.
      b1.focus();
      b1.remove();

      await waitFor(() => expect(a2).toHaveFocus());
    });

    it("wraps to the last container when the first container's first node is removed", async () => {
      const c1 = document.createElement('div');
      const c2 = document.createElement('div');
      const a1 = document.createElement('button');
      const a2 = document.createElement('button');
      const b1 = document.createElement('button');
      c1.append(a1, a2);
      c2.append(b1);
      document.body.append(c1, c2);

      trap = activateTrap([c1, c2]);
      expect(a1).toHaveFocus();

      a1.remove();

      await waitFor(() => expect(b1).toHaveFocus());
    });

    it('wraps to the next container when each container has one node', async () => {
      const c1 = document.createElement('div');
      const c2 = document.createElement('div');
      const a1 = document.createElement('button');
      const b1 = document.createElement('button');
      c1.append(a1);
      c2.append(b1);
      document.body.append(c1, c2);

      trap = activateTrap([c1, c2]);
      expect(a1).toHaveFocus();

      a1.remove();

      await waitFor(() => expect(b1).toHaveFocus());
    });

    it('skips a container with no tabbable nodes', async () => {
      const c1 = document.createElement('div');
      const c2 = document.createElement('div');
      const c3 = document.createElement('div');
      const a1 = document.createElement('button');
      const c1b = document.createElement('button');
      const c2b = document.createElement('button');
      c1.append(a1);
      c3.append(c1b, c2b);
      document.body.append(c1, c2, c3);

      trap = activateTrap([c1, c2, c3]);
      expect(a1).toHaveFocus();

      c1b.focus();
      c1b.remove();

      await waitFor(() => expect(a1).toHaveFocus());
    });
  });

  it('preserves focus restored by the app before the observer delivers', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    second.focus();
    // Remove, re-insert and re-focus synchronously: the queued mutation still
    // names `second` as removed, but the app already restored focus to it.
    second.remove();
    container.insertBefore(second, third);
    second.focus();

    // Let the MutationObserver microtask run; focus must stay on `second`.
    await Promise.resolve();
    await Promise.resolve();
    expect(second).toHaveFocus();
  });

  it('recovers focus when the trap is activated on the body itself', async () => {
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    document.body.append(first, second, third);

    trap = createFocusTrap(document.body, {
      delayInitialFocus: false,
      initialFocus: first,
      tabbableOptions: { displayCheck: 'none' },
    });
    trap.activate();
    expect(first).toHaveFocus();

    second.focus();
    // Removing the focused node makes the browser fall back to `body`, which
    // is also the trap container -- that fallback must not be mistaken for
    // restored focus, or recovery would never run.
    second.remove();

    // Backward direction: the next Tab would reach `third`, so focus goes to
    // the node that preceded `second`, which is `first`.
    await waitFor(() => expect(first).toHaveFocus());

    trap.deactivate({ returnFocus: false });
    trap = null;
    first.remove();
    third.remove();
  });
});
