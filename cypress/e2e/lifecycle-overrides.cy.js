import { createFocusTrap } from '../../index';

describe('lifecycle overrides', () => {
  let trap;

  afterEach(() => {
    trap?.deactivate({ returnFocus: false });
  });

  it('preserves focus behavior when overriding lifecycle callbacks with false or null', () => {
    cy.visit('index.html?bundle=cypress');
    cy.document().then((doc) => {
      const trigger = doc.createElement('button');
      const container = doc.createElement('div');
      const button = doc.createElement('button');
      container.appendChild(button);
      doc.body.append(trigger, container);
      const callback = cy.stub();
      trap = createFocusTrap(container, {
        document: doc,
        delayInitialFocus: false,
        delayReturnFocus: false,
        onActivate: callback,
        onPostActivate: callback,
        onPause: callback,
        onPostPause: callback,
        onUnpause: callback,
        onPostUnpause: callback,
        onDeactivate: callback,
        onPostDeactivate: callback,
      });

      trigger.focus();
      trap.activate({ onActivate: false, onPostActivate: null });
      expect(doc.activeElement).to.equal(button);
      trap.pause({ onPause: null, onPostPause: false });
      trigger.focus();
      expect(doc.activeElement).to.equal(trigger);
      trap.unpause({ onUnpause: false, onPostUnpause: null });
      expect(doc.activeElement).to.equal(button);
      trap.deactivate({ onDeactivate: null, onPostDeactivate: false });
      expect(doc.activeElement).to.equal(trigger);
      expect(callback).not.to.have.been.called;
    });
  });
});
