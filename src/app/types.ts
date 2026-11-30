export type PageActions = {
  openTask: (id: string) => void;
  newTask: () => void;
  notify: (message: string) => void;
};
