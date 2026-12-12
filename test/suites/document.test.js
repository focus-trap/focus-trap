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

  it('moves focus to the next tabbable node in tab order, not the first', async () => {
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

    await waitFor(() => expect(third).toHaveFocus());
  });

  it('moves focus past a removed subtree to the next tabbable node', async () => {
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

    await waitFor(() => expect(third).toHaveFocus());
  });

  it('does not move focus to a node that became disabled', async () => {
    const container = document.createElement('div');
    const first = document.createElement('button');
    const second = document.createElement('button');
    const third = document.createElement('button');
    container.append(first, second, third);
    document.body.appendChild(container);

    trap = activateTrap(container);
    expect(first).toHaveFocus();

    second.focus();
    // The cached tab order still contains `third`, but focusing it would be a
    // no-op, so the trap must fall back to its initial focus node instead.
    third.disabled = true;
    second.remove();

    await waitFor(() => expect(first).toHaveFocus());
  });
});
