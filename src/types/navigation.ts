export type NavView = 'notes' | 'todos' | 'tracker' | 'courses' | 'media' | 'vault'

export type FilterCategory = 'all' | 'pinned' | 'general' | 'personal' | 'work' | 'ideas' | 'to-do'

export interface NavItemConfig {
  id: NavView
  label: string
  iconName: 'FileText' | 'CheckSquare' | 'CalendarCheck' | 'GraduationCap' | 'Image' | 'Shield'
  badge?: string
}
