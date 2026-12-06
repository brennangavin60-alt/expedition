import { Button } from '../../ui/kit';
import { exportSave, importSave } from './savefile';
import { openPage } from './shell';
import { openShortcuts } from './Shortcuts';

/** Game menu entries (the 'menu' slot). Clicking any of them also closes the menu. */
export function MetaMenu() {
  return (
    <>
      <div className="mt-menu-grid">
        <Button icon="gear" onClick={() => openPage('settings')}>
          Settings
        </Button>
        <Button icon="scales" onClick={() => openPage('about')}>
          How it works
        </Button>
        <Button icon="trophy" onClick={() => openPage('runs')}>
          Past runs and achievements
        </Button>
        <Button icon="edit" onClick={openShortcuts}>
          Keyboard shortcuts
        </Button>
        <Button icon="download" onClick={exportSave}>
          Export save file
        </Button>
        <Button onClick={importSave}>Import save file</Button>
      </div>
    </>
  );
}
