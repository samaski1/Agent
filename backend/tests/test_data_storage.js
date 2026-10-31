const { 
  sequelize, User, Project, Task, Risk, ChangeRequest, Assumption, Issue, Document, DocumentVersion, AuditLog 
} = require('../models/index');

async function testStorage() {
  console.log('================================================================');
  console.log('     TESTING DATABASE STORAGE & PERSISTENCE OPERATIONAL CHECK   ');
  console.log('================================================================');

  try {
    // 1. Count seeded records
    const userCount = await User.count();
    const projCount = await Project.count();
    const taskCount = await Task.count();
    const riskCount = await Risk.count();

    console.log(`[Read Check] Existing Seeded Data:`);
    console.log(`  - Users: ${userCount}`);
    console.log(`  - Projects: ${projCount}`);
    console.log(`  - Tasks: ${taskCount}`);
    console.log(`  - Risks: ${riskCount}`);

    if (userCount === 0 || projCount === 0) {
      throw new Error('Database is empty! Seeding failed.');
    }

    // 2. Write new data (Create a new project, task, and assumption)
    console.log('\n[Write Check] Storing new test record entries...');
    
    const testProjectId = `test_proj_${Date.now()}`;
    const newProj = await Project.create({
      id: testProjectId,
      name: 'Automated DB Storage Verification Suite',
      code: `VER-${Math.floor(Math.random() * 1000)}`,
      description: 'Testing live multi-table writes and persistence.',
      status: 'In Progress',
      health: 'On Track',
      priority: 'High',
      progress: 25,
      budget: 5000000,
      spent: 100000,
      managerId: 'u2',
      pmoId: 'u1'
    });
    console.log(`✔ Created New Project: "${newProj.name}" (ID: ${newProj.id})`);

    const testTaskId = `test_task_${Date.now()}`;
    const newTask = await Task.create({
      id: testTaskId,
      projectId: testProjectId,
      title: 'Verify SQLite / PostgreSQL Transactional Writes',
      description: 'System operational test for data integrity.',
      status: 'In Progress',
      priority: 'Critical',
      assigneeId: 'u3',
      estimatedHours: 40,
      progress: 50
    });
    console.log(`✔ Created New Task: "${newTask.title}" (ID: ${newTask.id})`);

    const testAssumptionId = `test_as_${Date.now()}`;
    const newAssumption = await Assumption.create({
      id: testAssumptionId,
      projectId: testProjectId,
      text: 'Testing assumption persistence across backend server restarts.',
      category: 'Data Storage Verification',
      status: 'Validated',
      ownerId: 'u2'
    });
    console.log(`✔ Created New RAID Assumption: "${newAssumption.text.substring(0, 45)}..."`);

    // 3. Verify Read-After-Write
    console.log('\n[Verify Check] Fetching stored records back from Database...');
    const fetchedProj = await Project.findByPk(testProjectId);
    const fetchedTask = await Task.findByPk(testTaskId);
    const fetchedAssumption = await Assumption.findByPk(testAssumptionId);

    if (fetchedProj && fetchedTask && fetchedAssumption) {
      console.log('✔ Fetched Project from DB:', fetchedProj.name);
      console.log('✔ Fetched Task from DB:', fetchedTask.title, `(Progress: ${fetchedTask.progress}%)`);
      console.log('✔ Fetched Assumption from DB:', fetchedAssumption.text);
    } else {
      throw new Error('Data persistence check failed! Inserted records could not be retrieved.');
    }

    console.log('\n================================================================');
    console.log('   RESULT: DATABASE IS FULLY WORKING AND SUCCESSFULLY STORING DATA! ');
    console.log('================================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ DATABASE STORAGE TEST FAILED:', err.message);
    console.error(err);
    process.exit(1);
  }
}

testStorage();
