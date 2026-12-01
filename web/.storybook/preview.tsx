import type { Preview } from '@storybook/react-vite'
import '../src/index.css'

// The app's real stylesheet and tokens, plus a toolbar switch between the light and dark themes
// (the same data-theme attribute the app's theme toggle sets).
const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Color theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },
  decorators: [
    (Story, { globals }) => {
      document.documentElement.dataset.theme = globals.theme === 'dark' ? 'dark' : 'light'
      return (
        <div className="bg-bg p-6 text-fg">
          <Story />
        </div>
      )
    },
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    // Fail the a11y panel on violations instead of only listing them.
    a11y: { test: 'error' },
  },
}

export default preview
