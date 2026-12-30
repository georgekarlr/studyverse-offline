// PlayCanvas has no entity enabled event. Use the native post-state hook
// after components initialize, sharing one observer per entity across all
// consumers. It has no update phase and is never copied to a clone.
export const HIERARCHY_SOURCE = String.raw`
  function observeHierarchy(binding,entity,changed,scope){
    let system=binding.hierarchy;
    if (!system) {
      const {Component,ComponentSystem}=binding.library;
      class Observer extends Component {
        onPostStateChange(){this.fire('change');}
      }
      class ObserverSystem extends ComponentSystem {
        id='studyverseHierarchy';
        ComponentType=Observer;
        users=0;
        cloneComponent(){}
      }
      system=new ObserverSystem(binding.app);
      binding.app.systems.add(system);
      binding.hierarchy=system;
    }
    const observer=entity[system.id] || entity.addComponent(system.id);
    const handle=observer.on('change',changed,scope);
    system.users++;
    return ()=>{
      handle.off();
      if (!observer.hasEvent('change') && entity[system.id]===observer)
        entity.removeComponent(system.id);
      if (!--system.users) {
        binding.app.systems.remove(system);
        system.destroy();
        binding.hierarchy=null;
      }
    };
  }
`;
