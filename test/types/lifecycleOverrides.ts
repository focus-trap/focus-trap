import { createFocusTrap, type Options } from 'focus-trap';

const options: Options = {
  onActivate: ({ trap }) => {
    void trap.active;
  },
};

options.onActivate?.({ trap: createFocusTrap('div') });

const trap = createFocusTrap('div', options);
trap.activate({ onActivate: false, onPostActivate: null });
trap.activate({ onActivate: null, onPostActivate: false });
trap.deactivate({ onDeactivate: false, onPostDeactivate: null });
trap.deactivate({ onDeactivate: null, onPostDeactivate: false });
trap.pause({ onPause: false, onPostPause: null });
trap.pause({ onPause: null, onPostPause: false });
trap.unpause({ onUnpause: false, onPostUnpause: null });
trap.unpause({ onUnpause: null, onPostUnpause: false });
