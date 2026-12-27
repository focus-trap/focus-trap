import { createFocusTrap } from '../../index';

it('keeps focus set by onPostDeactivate after an outside click when focus is not returned by the trap', () => {
  cy.visit('index.html?bundle=cypress');
  cy.document().then((doc) => {
    const root = doc.createElement('div');
    root.innerHTML =
      '<button id="trigger">trigger</button><div id="trap"><button>inside</button></div><p id="outside">outside</p>';
    doc.body.prepend(root);
    const trigger = root.querySelector('#trigger');
    const onPostDeactivate = cy
      .stub()
      .as('onPostDeactivate')
      .callsFake(() => trigger.focus());
    const trap = createFocusTrap(root.querySelector('#trap'), {
      document: doc,
      trapStack: [],
      clickOutsideDeactivates: true,
      returnFocusOnDeactivate: false,
      onPostDeactivate,
    });
    trigger.addEventListener('click', () => trap.activate());
  });

  cy.get('#trigger').click();
  cy.get('#trap button').should('be.focused');

  cy.get('#outside').click();
  cy.get('@onPostDeactivate').should('have.been.calledOnce');
  cy.get('#trigger').should('be.focused');
});
