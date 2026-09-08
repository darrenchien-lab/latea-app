'use strict'

const app = require('./app');

const PORT = process.env.PORT || 57;

app.listen(PORT, () => {
  console.log(`Server is running on port: ${PORT}`);
});
