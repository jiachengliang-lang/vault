import { composeStories, setProjectAnnotations } from '@storybook/react-vite'
import type { Meta, StoryFn } from '@storybook/react-vite'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import preview from '../.storybook/preview'
import { axeViolations } from './test/axe'

// Every story is also a test: it must render, and axe must find nothing. New *.stories.tsx files
// are picked up automatically.
setProjectAnnotations(preview)

type StoryModule = { default: Meta } & Record<string, StoryFn>
const modules = import.meta.glob<StoryModule>('./**/*.stories.tsx', { eager: true })

describe.each(Object.entries(modules))('%s', (_file, mod) => {
  const stories = Object.entries(composeStories(mod))
  it.each(stories)('%s has no axe violations', async (_name, Story) => {
    const { container } = render(<Story />)
    expect(await axeViolations(container)).toEqual([])
  })
})
